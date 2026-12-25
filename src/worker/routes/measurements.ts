import { Hono, type Context } from 'hono';
import type { z } from 'zod';
import {
  bpProblems,
  noteMaxFor,
  noteTooLong,
  overBpLimit,
  urineProblem,
  valueProblem,
  type LogItem,
  type Measurement,
} from '../../shared/measurements';
import { asNeededCheck, checkText, nearTimes } from '../../shared/asNeeded';
import { optionalText, versionAt } from '../../shared/schedule';
import { measurementBody } from '../../shared/schemas';
import { addDays, careDate, localToUtc } from '../../shared/tz';
import { claimBpAlert, courier } from '../lib/alerts';
import { now, nowIso } from '../lib/clock';
import type { Env } from '../env';
import { AGENT_VIA, byVoice, isUniqueViolation, type CircleRow, type MemberRow } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { requireSession, waitUntil, type AppEnv } from '../lib/session';
import { doseTaken, findDose, loadItems } from '../lib/today';
import { checkEditable } from '../lib/history';

export const measurements = new Hono<AppEnv>();
measurements.use('*', requireSession);

/**
 * Who is saving, and how the rest of the app hears of it: a phone's request, or an assistant's
 * tool call (014 plan: one path for writes, so the checks cannot drift).
 */
export interface Writer {
  env: Env;
  circle: CircleRow;
  member: MemberRow;
  /** 014 FR-1431: the connection the write came through; absent for a phone. */
  agent?: { id: string; name: string };
  /** 014 FR-1424: check everything, save nothing, tell no one. */
  dryRun?: boolean;
  /** FR-208: tell the open screens. */
  changed(): void;
  /** Work that may finish after the answer is sent. */
  later(p: Promise<unknown>): void;
}

export const writerOf = (c: Context<AppEnv>): Writer => ({
  env: c.env,
  circle: c.get('circle'),
  member: c.get('member'),
  changed: () => notify(c, c.get('circle').id),
  later: (p) => waitUntil(c, p),
});

/** 014 FR-1431: "Saad via Claude". */
const byName = (w: Writer) => (w.agent ? `${w.member.name} via ${w.agent.name}` : w.member.name);
/** The `via` and `agent_connection_id` of a new row. */
const madeBy = (w: Writer) => [w.agent ? AGENT_VIA + w.agent.name : null, w.agent?.id ?? null];

interface Row {
  id: string;
  kind: 'bp' | 'urine';
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volume_ml: number | null;
  note: string | null;
  taken_at: string;
  by_name: string;
}

const toMeasurement = (r: Row): Measurement => ({
  id: r.id,
  kind: r.kind,
  systolic: r.systolic,
  diastolic: r.diastolic,
  pulse: r.pulse,
  volumeMl: r.volume_ml,
  takenAt: r.taken_at,
  by: r.by_name,
  note: r.note, // 004 FR-320
});

/** FR-303/FR-304: the day's live entries, oldest first; 012: custom items to log any time. */
export async function dayMeasurements(
  db: D1Database,
  circle: { id: string; time_zone: string },
  date: string,
  t: number,
) {
  const circleId = circle.id;
  const [{ results }, custom, items] = await Promise.all([
    db
      .prepare(
        `SELECT x.id, x.kind, x.systolic, x.diastolic, x.pulse, x.volume_ml, x.note, x.taken_at, ${byVoice('x', 'm')} AS by_name
       FROM measurement x JOIN member m ON m.id = x.recorded_by
       WHERE x.circle_id = ? AND x.care_date = ? AND x.removed_at IS NULL
       ORDER BY x.taken_at, x.rowid`,
      )
      .bind(circleId, date)
      .all<Row>(),
    // Entries that completed a dose show on that dose's row, not here.
    db
      .prepare(
        `SELECT e.id, e.item_id, e.value, e.unit, e.note, e.taken_at, ${byVoice('e', 'm')} AS by_name
         FROM custom_entry e JOIN member m ON m.id = e.recorded_by
         WHERE e.circle_id = ? AND e.care_date = ? AND e.removed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM dose_record r WHERE r.entry_id = e.id)
         ORDER BY e.taken_at, e.rowid`,
      )
      .bind(circleId, date)
      .all<EntryRow>(),
    loadItems(db, circleId),
  ]);
  const end = Math.min(t, localToUtc(addDays(date, 1), '00:00', circle.time_zone) - 1);
  // 013 FR-1303: as-needed doses in the 24 hours before the day's end (they may be yesterday's),
  // and since midnight.
  const asNeededItems = items.filter((i) => {
    const v = versionAt(i.versions, end);
    return v?.asNeeded && i.kind === 'medicine';
  });
  const recent = asNeededItems.length
    ? (
        await db
          .prepare(
            `SELECT e.item_id, e.taken_at, m.name AS by_name FROM custom_entry e
             JOIN member m ON m.id = e.recorded_by
             WHERE e.circle_id = ? AND e.removed_at IS NULL AND e.taken_at >= ? AND e.taken_at <= ?
             ORDER BY e.taken_at DESC`,
          )
          .bind(
            circleId,
            new Date(nearTimes(end, circle.time_zone).from).toISOString(),
            new Date(end).toISOString(),
          )
          .all<{ item_id: string; taken_at: string; by_name: string }>()
      ).results
    : [];
  const all = results.map(toMeasurement);
  const urine = all.filter((m) => m.kind === 'urine');
  // FR-1103: custom items with no times in force on this day, plus any with entries.
  // 003 FR-254 (audit 2026-12-10): and timed ones with a unit (Blood sugar at 8 AM can still
  // take a reading at 3 PM from "Log a reading").
  const logs: LogItem[] = [];
  for (const item of items) {
    // 013 FR-1303: as-needed medicines are logged like Other items with no times.
    const prn = asNeededItems.includes(item);
    const had = custom.results.some((e) => e.item_id === item.id);
    if (item.kind !== 'custom' && !prn && !(item.kind === 'medicine' && had)) continue;
    const entries = custom.results.filter((e) => e.item_id === item.id);
    const v = versionAt(item.versions, end);
    const loggable = v !== null && (v.times.length === 0 || v.unit !== null);
    if (!loggable && entries.length === 0) continue;
    const name = (v ?? item.versions.at(-1)!).name;
    logs.push({
      itemId: item.id,
      name,
      unit: v ? v.unit : (item.versions.at(-1)?.unit ?? null),
      range: (v ?? item.versions.at(-1))?.range ?? null,
      ...(item.kind === 'medicine' ? { medicine: true } : {}),
      // 013: only while it is in force (a stopped one keeps its entries, with no Given button).
      ...(prn && v?.asNeeded
        ? {
            doseText: v.doseText,
            asNeeded: {
              ...v.asNeeded,
              recent: recent
                .filter((r) => r.item_id === item.id)
                .map((r) => ({ takenAt: r.taken_at, by: r.by_name })),
            },
          }
        : {}),
      entries: entries.map((e) => toEntry(e, name)),
    });
  }
  return {
    bp: all.filter((m) => m.kind === 'bp'),
    urine,
    urineTotalMl: urine.reduce((n, m) => n + (m.volumeMl ?? 0), 0),
    logs,
  };
}

/** 004 FR-314: how long after a check's time a reading taken on the next care day still links. */
const LINK_AFTER_MS = 2 * 60 * 60_000;

/** A reading links to a dose on the same care day, or up to 2 hours after it across midnight. */
export function linkable(
  doseAt: string,
  doseDate: string,
  takenAt: string,
  takenDate: string,
): boolean {
  if (doseDate === takenDate) return true;
  const gap = Date.parse(takenAt) - Date.parse(doseAt);
  return gap >= 0 && gap <= LINK_AFTER_MS;
}

interface EntryRow {
  id: string;
  item_id: string;
  value: number | null;
  unit: string | null;
  note: string | null;
  taken_at: string;
  by_name: string;
}

const toEntry = (e: EntryRow, name: string): Measurement => ({
  id: e.id,
  kind: 'custom',
  systolic: null,
  diastolic: null,
  pulse: null,
  volumeMl: null,
  takenAt: e.taken_at,
  by: e.by_name,
  itemId: e.item_id,
  name,
  value: e.value,
  unit: e.unit,
  note: e.note,
});

/**
 * 013 FR-1306: the as-needed doses near `at` (by others too), and the check they raise.
 * `except` leaves out the entry being edited (IMP-187).
 */
export async function asNeededNear(
  db: D1Database,
  itemId: string,
  limits: Parameters<typeof asNeededCheck>[0],
  at: number,
  today: string,
  zone: string,
  except?: string,
) {
  const span = nearTimes(at, zone);
  const lo = new Date(span.from).toISOString();
  const hi = new Date(span.to).toISOString();
  const { results: near } = await db
    .prepare(
      `SELECT e.id, e.taken_at, e.care_date, m.name AS by_name FROM custom_entry e
       JOIN member m ON m.id = e.recorded_by
       WHERE e.item_id = ? AND e.removed_at IS NULL AND e.taken_at >= ? AND e.taken_at <= ?`,
    )
    .bind(itemId, lo, hi)
    .all<{ id: string; taken_at: string; care_date: string; by_name: string }>();
  const given = near
    .filter((r) => r.id !== except)
    .map((r) => ({ takenAt: r.taken_at, by: r.by_name, day: r.care_date }));
  const check = asNeededCheck(limits, given, at, (g) =>
    given.some((x) => x === g && x.day === today),
  );
  return { check, count: near.length, lo, hi };
}

type Body = z.infer<typeof measurementBody>;

/** FR-308: every field that is wrong, and what to say. */
function checkBp(systolic: number, diastolic: number, pulse: number | null): void {
  const p = bpProblems(systolic, diastolic, pulse);
  const fields = Object.keys(p);
  if (fields.length) throw new AppError('invalid_input', { fields }, Object.values(p).join(' '));
}

/** 004 FR-345: how old a BP reading may be and still send the over-the-limit alert. */
const BP_ALERT_RECENT_MS = 6 * 60 * 60_000;

/**
 * 004 FR-340 (D-026, IMP-245): a saved reading at or above the family's own limit tells everyone
 * with alerts on. FR-345: only one taken in the last 6 hours; an older one is history, and an
 * urgent alert would read as a crisis now. `replaces` is the entry this one is an edit of.
 */
export async function alertIfOver(
  w: Pick<Writer, 'env' | 'circle' | 'later'>,
  m: { id: string; systolic: number; diastolic: number; takenAt: string },
  t: number,
  replaces?: string,
): Promise<void> {
  const { circle } = w;
  const limit = { systolic: circle.bp_alert_systolic, diastolic: circle.bp_alert_diastolic };
  if (t - Date.parse(m.takenAt) > BP_ALERT_RECENT_MS) return;
  if (!overBpLimit(m.systolic, m.diastolic, limit)) return;
  // The reading is saved already: nothing here may turn its answer into an error.
  const log = (err: unknown) =>
    console.error(JSON.stringify({ event: 'bp_alert_failed', error: String(err) }));
  const alert = await claimBpAlert(courier(w.env, circle, t), m.id, replaces).catch(log);
  if (alert) w.later(alert.send().catch(log));
}

// FR-301, FR-302, FR-305, FR-306, FR-308
measurements.post('/', async (c) => {
  const body = await readBody(c, measurementBody);
  if (!body.requestId) return create(c, body);
  // FR-347 (IMP-247): the same sheet tried again, or at the same moment, is one entry.
  let first = await savedBy(c, body);
  if (!first) {
    try {
      return await create(c, body);
    } catch (err) {
      // The other try may have got there first: its entry then answers for this one too.
      first = await savedBy(c, body);
      if (!first) throw err;
    }
  }
  try {
    return await sameSheet(c, body, first);
  } catch (err) {
    // Two changed tries at once: the other one's edit is the entry now, so look again.
    if (!(err instanceof AppError) || err.code !== 'measurement_gone') throw err;
    return sameSheet(c, body, first);
  }
});

/** FR-347: the entry this member's requestId made, whatever became of it since. */
async function savedBy(c: Context<AppEnv>, body: Body): Promise<string | null> {
  const table = body.kind === 'custom' ? 'custom_entry' : 'measurement';
  const row = await c.env.DB.prepare(
    `SELECT id FROM ${table} WHERE recorded_by = ? AND request_id = ?`,
  )
    .bind(c.get('member').id, body.requestId)
    .first<{ id: string }>();
  return row?.id ?? null;
}

/** FR-347: whether a try says the same as an entry. No time sent means "whenever it was saved". */
function sameValues(body: Body, e: Stored): boolean {
  if (optionalText(body.note) !== e.note) return false;
  if (body.takenAt && Date.parse(body.takenAt) !== Date.parse(e.taken_at)) return false;
  if (body.kind === 'bp')
    return (
      body.systolic === e.systolic &&
      body.diastolic === e.diastolic &&
      (body.pulse ?? null) === e.pulse
    );
  if (body.kind === 'urine') return body.volumeMl === e.volume_ml;
  return body.value === e.value;
}

/** FR-347: a try from a sheet whose entry `firstId` is already saved. */
async function sameSheet(c: Context<AppEnv>, body: Body, firstId: string): Promise<Response> {
  const circle = c.get('circle');
  const me = c.get('member');
  const db = c.env.DB;
  let entry = (await loadStored(db, circle.id, firstId))!;
  if (body.kind !== entry.kind || (body.kind === 'custom' && body.itemId !== entry.item_id)) {
    throw new AppError('invalid_input', { fields: ['requestId'] });
  }
  // Follow Edit and Undo to the entry as it is now.
  let known = sameValues(body, entry);
  let by = { id: me.id, name: me.name };
  for (;;) {
    const next = await db
      .prepare(
        `SELECT x.id, m.id AS by_id, m.name AS by_name FROM ${entry.table} x
         JOIN member m ON m.id = x.recorded_by WHERE x.replaces = ?`,
      )
      .bind(entry.id)
      .first<{ id: string; by_id: string; by_name: string }>();
    if (!next) break;
    entry = (await loadStored(db, circle.id, next.id))!;
    by = { id: next.by_id, name: next.by_name };
    if (by.id === me.id) known = sameValues(body, entry);
  }
  if (entry.removed_at) throw new AppError('measurement_gone');
  if (known) {
    return c.json(await asMeasurement(db, circle.id, entry, entry, entry.id, by.name), 200);
  }
  // Someone else changed it since: two people's numbers are not merged unseen.
  if (by.id !== me.id) throw new AppError('measurement_restored');
  return replaceEntry(c, body, entry.id);
}

/** 012 FR-1104: 80 characters; 004 FR-351: 200 on the Note item. */
function checkNote(note: string | null, item: { name: string; unit?: string | null }) {
  const max = noteMaxFor(item);
  if (noteTooLong(note, max))
    throw new AppError('invalid_input', { fields: ['note'] }, `Note: up to ${max} characters.`);
}

const create = async (c: Context<AppEnv>, body: Body) =>
  c.json(await createReading(writerOf(c), body), 201);

/**
 * A new entry, with every check the app makes. A dry run (014 FR-1424) stops before the first
 * write and returns the entry as it would be, with no id.
 */
export async function createReading(w: Writer, body: Body): Promise<Measurement> {
  const { circle, member: me } = w;
  const db = w.env.DB;
  const requestId = body.requestId ?? null;
  const t = now().getTime();
  const taken = body.takenAt ? Date.parse(body.takenAt) : t;
  if (Number.isNaN(taken) || taken > t + 60_000) {
    throw new AppError('invalid_input', { fields: ['takenAt'] });
  }
  const takenAt = new Date(Math.min(taken, t)).toISOString();
  // 008 FR-706: any day in the correction window; the entry counts on the day it was taken.
  const today = careDate(takenAt, circle.time_zone);
  checkEditable(today, circle, t);

  const id = w.dryRun ? '' : crypto.randomUUID();
  const ts = nowIso();
  if (body.kind === 'custom') {
    // 012 FR-1104 – FR-1107: the item must exist then; its unit at that moment is copied in.
    const item = (await loadItems(db, circle.id)).find(
      (i) => i.id === body.itemId && (i.kind === 'custom' || i.kind === 'medicine'),
    );
    // An entry from before the item was added (a picked earlier time, or "now" rounded down to the
    // minute just after adding it) uses the first version; after a stop there is none.
    const first = item?.versions.find((x) => x.version === 1);
    const v = !item
      ? null
      : first && Date.parse(takenAt) < Date.parse(first.effectiveFrom)
        ? first
        : versionAt(item.versions, Date.parse(takenAt));
    if (!item || !v) throw new AppError('item_not_found');
    // 013: a medicine takes entries only while it is as needed, and they have no number.
    if (item.kind === 'medicine' && !v.asNeeded) throw new AppError('item_not_found');
    if (v.asNeeded && body.value !== null) {
      throw new AppError('invalid_input', { fields: ['value'] });
    }
    // 013 FR-1306: the server checks again, so a dose given on another phone is never missed.
    const guard =
      v.asNeeded && !body.confirmed && !body.dose
        ? await asNeededNear(db, item.id, v.asNeeded, Date.parse(takenAt), today, circle.time_zone)
        : null;
    if (guard?.check) {
      throw new AppError(
        'as_needed_check',
        { check: guard.check },
        `${v.name}: ${checkText(guard.check, t, circle.time_zone)}`,
      );
    }
    // 012 FR-1114 (IMP-214): never a number under a unit the person did not see.
    if (body.unit !== undefined && (body.unit ?? null) !== v.unit) {
      throw new AppError('unit_changed', { unit: v.unit, range: v.range ?? null });
    }
    const problem = valueProblem(body.value, v.unit, v.range ?? null);
    if (problem) throw new AppError('invalid_input', { fields: ['value'] }, problem);
    const note = optionalText(body.note);
    checkNote(note, v); // 004 FR-351
    const entry = db
      .prepare(
        `INSERT INTO custom_entry
        (id, circle_id, item_id, value, unit, note, taken_at, care_date, recorded_by, recorded_at, request_id, via, agent_connection_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        circle.id,
        item.id,
        body.value,
        v.unit,
        note,
        takenAt,
        today,
        me.id,
        ts,
        requestId,
        ...madeBy(w),
      );
    const saved = toEntry(
      {
        id,
        item_id: item.id,
        value: body.value,
        unit: v.unit,
        note,
        taken_at: takenAt,
        by_name: byName(w),
      },
      v.name,
    );
    if (w.dryRun) {
      // FR-1104: a dose it would complete is checked too.
      if (body.dose) {
        const { dose, date } = await findDose(db, circle, body.dose.itemId, body.dose.at, t);
        if (dose.itemId !== item.id || !linkable(dose.at, date, takenAt, today))
          throw new AppError('dose_unknown');
      }
      return saved;
    }
    if (guard) {
      // IMP-186: written only if nobody added a dose near this time since the check, so two
      // phones giving it at the same moment cannot both pass the gap or the daily limit.
      const res = await db
        .prepare(
          `INSERT INTO custom_entry
          (id, circle_id, item_id, value, unit, note, taken_at, care_date, recorded_by, recorded_at, request_id, via, agent_connection_id)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT COUNT(*) FROM custom_entry WHERE item_id = ? AND removed_at IS NULL
                AND taken_at >= ? AND taken_at <= ?) = ?`,
        )
        .bind(
          id,
          circle.id,
          item.id,
          body.value,
          v.unit,
          note,
          takenAt,
          today,
          me.id,
          ts,
          requestId,
          ...madeBy(w),
          item.id,
          guard.lo,
          guard.hi,
          guard.count,
        )
        .run();
      if (!res.meta.changes) {
        const again = await asNeededNear(
          db,
          item.id,
          v.asNeeded!,
          Date.parse(takenAt),
          today,
          circle.time_zone,
        );
        const check = again.check;
        if (check) {
          throw new AppError(
            'as_needed_check',
            { check },
            `${v.name}: ${checkText(check, t, circle.time_zone)}`,
          );
        }
        // Something near changed but raises no check (an entry was removed): try once more.
        throw new AppError('conflict_retry');
      }
    } else if (!body.dose) {
      await entry.run();
    } else {
      // FR-1104: the entry completes a scheduled dose of this item, atomically.
      const { dose, date } = await findDose(db, circle, body.dose.itemId, body.dose.at, t);
      if (dose.itemId !== item.id || !linkable(dose.at, date, takenAt, today))
        throw new AppError('dose_unknown');
      try {
        await db.batch([
          entry,
          db
            .prepare(
              `INSERT INTO dose_record
              (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, entry_id)
             VALUES (?, ?, ?, ?, ?, 'given', ?, ?, ?, ?)`,
            )
            .bind(crypto.randomUUID(), circle.id, item.id, dose.at, date, takenAt, me.id, ts, id),
        ]);
      } catch (err) {
        if (isUniqueViolation(err)) throw await doseTaken(db, circle, dose.itemId, dose.at);
        throw err;
      }
    }
    w.changed();
    return saved;
  }
  const insert = db.prepare(
    `INSERT INTO measurement
      (id, circle_id, kind, systolic, diastolic, pulse, volume_ml, note, taken_at, care_date, recorded_by, recorded_at, request_id, via, agent_connection_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const note = optionalText(body.note); // 004 FR-320
  const saved = toMeasurement({
    id,
    kind: body.kind,
    systolic: body.kind === 'bp' ? body.systolic : null,
    diastolic: body.kind === 'bp' ? body.diastolic : null,
    pulse: body.kind === 'bp' ? (body.pulse ?? null) : null,
    volume_ml: body.kind === 'urine' ? body.volumeMl : null,
    note,
    taken_at: takenAt,
    by_name: byName(w),
  });

  if (body.kind === 'urine') {
    const problem = urineProblem(body.volumeMl);
    if (problem) throw new AppError('invalid_input', { fields: ['volumeMl'] }, problem);
    if (w.dryRun) return saved;
    await insert
      .bind(
        id,
        circle.id,
        'urine',
        null,
        null,
        null,
        body.volumeMl,
        note,
        takenAt,
        today,
        me.id,
        ts,
        requestId,
        ...madeBy(w),
      )
      .run();
  } else {
    const pulse = body.pulse ?? null;
    checkBp(body.systolic, body.diastolic, pulse);
    const row = insert.bind(
      id,
      circle.id,
      'bp',
      body.systolic,
      body.diastolic,
      pulse,
      null,
      note,
      takenAt,
      today,
      me.id,
      ts,
      requestId,
      ...madeBy(w),
    );
    if (!body.dose) {
      if (w.dryRun) return saved;
      await row.run();
    } else {
      // FR-305: the reading completes a scheduled BP check, atomically.
      const { dose, date } = await findDose(db, circle, body.dose.itemId, body.dose.at, t);
      if (dose.kind !== 'bp' || !linkable(dose.at, date, takenAt, today))
        throw new AppError('dose_unknown');
      if (w.dryRun) return saved;
      try {
        await db.batch([
          row,
          db
            .prepare(
              `INSERT INTO dose_record
              (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, measurement_id)
             VALUES (?, ?, ?, ?, ?, 'given', ?, ?, ?, ?)`,
            )
            .bind(
              crypto.randomUUID(),
              circle.id,
              dose.itemId,
              dose.at,
              date,
              takenAt,
              me.id,
              ts,
              id,
            ),
        ]);
      } catch (err) {
        if (isUniqueViolation(err)) throw await doseTaken(db, circle, dose.itemId, dose.at);
        throw err;
      }
    }
    await alertIfOver(w, { id, systolic: body.systolic, diastolic: body.diastolic, takenAt }, t);
  }
  w.changed();
  return saved;
}

// FR-307
measurements.delete('/:id', async (c) => {
  await removeReading(writerOf(c), c.req.param('id'));
  return c.json({ ok: true });
});

/**
 * FR-307: Remove. The entry is kept and marked removed, with who and when. A dry run (014
 * FR-1424) makes the checks and removes nothing.
 */
export async function removeReading(w: Writer, id: string): Promise<void> {
  const { circle } = w;
  const db = w.env.DB;
  const me = w.member.id;
  const entry = await db
    .prepare('SELECT care_date, removed_at FROM custom_entry WHERE id = ? AND circle_id = ?')
    .bind(id, circle.id)
    .first<{ care_date: string; removed_at: string | null }>();
  if (entry) {
    // 012 FR-1106: kept and marked removed; a dose it completed opens again.
    if (entry.removed_at) throw new AppError('measurement_gone');
    checkEditable(entry.care_date, circle, now().getTime());
    if (w.dryRun) return;
    const ts = nowIso();
    const res = await db.batch([
      db
        .prepare(
          'UPDATE custom_entry SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL',
        )
        .bind(ts, me, id),
      db
        .prepare(
          'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE entry_id = ? AND undone_at IS NULL',
        )
        .bind(ts, me, id),
    ]);
    if (!res[0]!.meta.changes) throw new AppError('measurement_gone');
    w.changed();
    return;
  }
  const row = await db
    .prepare('SELECT care_date, removed_at FROM measurement WHERE id = ? AND circle_id = ?')
    .bind(id, circle.id)
    .first<{ care_date: string; removed_at: string | null }>();
  if (!row || row.removed_at) throw new AppError('measurement_gone');
  checkEditable(row.care_date, circle, now().getTime()); // 008 FR-706
  if (w.dryRun) return;
  const ts = nowIso();
  const res = await db.batch([
    db
      .prepare(
        'UPDATE measurement SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL',
      )
      .bind(ts, me, id),
    // A BP check completed by this reading opens again. By the reading, in the same write
    // (IMP-349): a record a time change made a moment ago is found too.
    db
      .prepare(
        'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE measurement_id = ? AND undone_at IS NULL',
      )
      .bind(ts, me, id),
  ]);
  if (!res[0]!.meta.changes) throw new AppError('measurement_gone');
  w.changed();
}

/** An entry with everything Undo and Edit need, from either table. */
interface Stored {
  table: 'measurement' | 'custom_entry';
  id: string;
  kind: 'bp' | 'urine' | 'custom';
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volume_ml: number | null;
  item_id: string | null;
  value: number | null;
  unit: string | null;
  note: string | null;
  taken_at: string;
  care_date: string;
  removed_at: string | null;
  /** 014 FR-1417: the assistant connection that made it; null for a phone. */
  agent_connection_id: string | null;
  /** The latest dose this entry completed, if any. */
  dose: {
    id: string;
    item_id: string;
    scheduled_at: string;
    care_date: string;
    undone_at: string | null;
  } | null;
}

export async function loadStored(
  db: D1Database,
  circleId: string,
  id: string,
): Promise<Stored | null> {
  const m = await db
    .prepare(
      `SELECT id, kind, systolic, diastolic, pulse, volume_ml, note, taken_at, care_date, removed_at,
              agent_connection_id
       FROM measurement WHERE id = ? AND circle_id = ?`,
    )
    .bind(id, circleId)
    .first<Omit<Stored, 'table' | 'item_id' | 'value' | 'unit' | 'dose'>>();
  const e = m
    ? null
    : await db
        .prepare(
          `SELECT id, item_id, value, unit, note, taken_at, care_date, removed_at,
                  agent_connection_id
           FROM custom_entry WHERE id = ? AND circle_id = ?`,
        )
        .bind(id, circleId)
        .first<{
          id: string;
          item_id: string;
          value: number | null;
          unit: string | null;
          note: string | null;
          taken_at: string;
          care_date: string;
          removed_at: string | null;
          agent_connection_id: string | null;
        }>();
  if (!m && !e) return null;
  const table = m ? 'measurement' : 'custom_entry';
  const dose = await db
    .prepare(
      `SELECT id, item_id, scheduled_at, care_date, undone_at FROM dose_record
       WHERE ${m ? 'measurement_id' : 'entry_id'} = ? ORDER BY recorded_at DESC, rowid DESC LIMIT 1`,
    )
    .bind(id)
    .first<NonNullable<Stored['dose']>>();
  const blank = { systolic: null, diastolic: null, pulse: null, volume_ml: null };
  return m
    ? { ...m, table, item_id: null, value: null, unit: null, dose }
    : { ...e!, ...blank, table, kind: 'custom', dose };
}

type Values = Pick<Stored, 'systolic' | 'diastolic' | 'pulse' | 'volume_ml' | 'value' | 'note'> & {
  taken_at: string;
  care_date: string;
};

/**
 * The new row for Undo or Edit. With `guard`, it is only written if the old row was removed in
 * this same batch (`removed_at = guard.ts AND removed_by = guard.me`), so a Remove from another
 * phone at the same moment cannot leave two live entries.
 */
function insertCopy(
  db: D1Database,
  old: Stored,
  v: Values,
  ids: { id: string; circle: string; me: string; ts: string },
  how: 'edit' | 'undo',
): D1PreparedStatement {
  const guard =
    how === 'edit'
      ? ` WHERE EXISTS (SELECT 1 FROM ${old.table} WHERE id = ? AND removed_at = ? AND removed_by = ?)`
      : '';
  const tail = how === 'edit' ? [old.id, ids.ts, ids.me] : [];
  if (old.table === 'custom_entry') {
    return db
      .prepare(
        `INSERT INTO custom_entry
          (id, circle_id, item_id, value, unit, note, taken_at, care_date, recorded_by, recorded_at, replaces, replace_kind)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${guard}`,
      )
      .bind(
        ids.id,
        ids.circle,
        old.item_id,
        v.value,
        old.unit,
        v.note,
        v.taken_at,
        v.care_date,
        ids.me,
        ids.ts,
        old.id,
        how,
        ...tail,
      );
  }
  return db
    .prepare(
      `INSERT INTO measurement
        (id, circle_id, kind, systolic, diastolic, pulse, volume_ml, note, taken_at, care_date, recorded_by, recorded_at, replaces, replace_kind)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${guard}`,
    )
    .bind(
      ids.id,
      ids.circle,
      old.kind,
      v.systolic,
      v.diastolic,
      v.pulse,
      v.volume_ml,
      v.note,
      v.taken_at,
      v.care_date,
      ids.me,
      ids.ts,
      old.id,
      how,
      ...tail,
    );
}

/** The dose the old entry completed, completed again by the new one. */
function regive(
  db: D1Database,
  old: Stored,
  dose: NonNullable<Stored['dose']>,
  newId: string,
  givenAt: string,
  ids: { circle: string; me: string; ts: string },
): D1PreparedStatement {
  const link = old.table === 'measurement' ? 'measurement_id' : 'entry_id';
  return db
    .prepare(
      `INSERT INTO dose_record
        (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, ${link})
       SELECT ?, ?, ?, ?, ?, 'given', ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM ${old.table} WHERE id = ?)`,
    )
    .bind(
      crypto.randomUUID(),
      ids.circle,
      dose.item_id,
      dose.scheduled_at,
      dose.care_date,
      givenAt,
      ids.me,
      ids.ts,
      newId,
      newId,
    );
}

async function customName(db: D1Database, circleId: string, itemId: string, takenAt: string) {
  const versions = (await loadItems(db, circleId)).find((i) => i.id === itemId)?.versions ?? [];
  return (versionAt(versions, Date.parse(takenAt)) ?? versions.at(-1))?.name ?? 'Entry';
}

export async function asMeasurement(
  db: D1Database,
  circleId: string,
  old: Stored,
  v: Values,
  id: string,
  by: string,
): Promise<Measurement> {
  if (old.table === 'custom_entry') {
    const name = await customName(db, circleId, old.item_id!, v.taken_at);
    return toEntry(
      {
        id,
        item_id: old.item_id!,
        value: v.value,
        unit: old.unit,
        note: v.note,
        taken_at: v.taken_at,
        by_name: by,
      },
      name,
    );
  }
  return toMeasurement({
    id,
    kind: old.kind as 'bp' | 'urine',
    systolic: v.systolic,
    diastolic: v.diastolic,
    pulse: v.pulse,
    volume_ml: v.volume_ml,
    note: v.note,
    taken_at: v.taken_at,
    by_name: by,
  });
}

// FR-312: Undo a Remove. The same values and time come back as a new entry.
measurements.post('/:id/restore', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const db = c.env.DB;
  const old = await loadStored(db, circle.id, c.req.param('id'));
  if (!old) throw new AppError('measurement_gone');
  if (!old.removed_at) throw new AppError('measurement_live');
  const t = now().getTime();
  checkEditable(old.care_date, circle, t);
  const taken = await db
    .prepare(`SELECT 1 FROM ${old.table} WHERE replaces = ?`)
    .bind(old.id)
    .first();
  if (taken) throw new AppError('measurement_restored');
  // 013 FR-1306 (IMP-351): an as-needed dose that comes back is checked like a new one, so a dose
  // given since the removal is never doubled without being asked.
  const sent = (await c.req.json().catch(() => null)) as { confirmed?: unknown } | null;
  if (old.kind === 'custom' && old.item_id && sent?.confirmed !== true) {
    const versions =
      (await loadItems(db, circle.id)).find((i) => i.id === old.item_id)?.versions ?? [];
    const v = versionAt(versions, Date.parse(old.taken_at));
    if (v?.asNeeded) {
      const { check } = await asNeededNear(
        db,
        old.item_id,
        v.asNeeded,
        Date.parse(old.taken_at),
        old.care_date,
        circle.time_zone,
      );
      if (check) {
        throw new AppError(
          'as_needed_check',
          { check },
          `${v.name}: ${checkText(check, t, circle.time_zone)}`,
        );
      }
    }
  }

  const id = crypto.randomUUID();
  const ts = nowIso();
  const ids = { id, circle: circle.id, me: me.id, ts };
  const v: Values = { ...old };
  // Only a dose this removal opened again (not one undone on its own earlier).
  const dose = old.dose && old.dose.undone_at === old.removed_at ? old.dose : null;
  try {
    await db.batch([
      insertCopy(db, old, v, ids, 'undo'),
      ...(dose ? [regive(db, old, dose, id, old.taken_at, ids)] : []),
    ]);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const again = await db
      .prepare(`SELECT 1 FROM ${old.table} WHERE replaces = ?`)
      .bind(old.id)
      .first();
    if (again || !dose) throw new AppError('measurement_restored');
    throw await doseTaken(db, circle, dose.item_id, dose.scheduled_at);
  }
  notify(c, circle.id);
  return c.json(await asMeasurement(db, circle.id, old, v, id, me.name), 201);
});

// FR-313: Edit = remove the old entry and add the new values, in one step.
measurements.put('/:id', async (c) =>
  replaceEntry(c, await readBody(c, measurementBody), c.req.param('id')),
);

async function replaceEntry(c: Context<AppEnv>, body: Body, oldId: string): Promise<Response> {
  const circle = c.get('circle');
  const me = c.get('member');
  const db = c.env.DB;
  const old = await loadStored(db, circle.id, oldId);
  if (!old || old.removed_at) throw new AppError('measurement_gone');
  if (body.kind !== old.kind || (body.kind === 'custom' && body.itemId !== old.item_id)) {
    throw new AppError('invalid_input', { fields: ['kind'] });
  }
  const t = now().getTime();
  checkEditable(old.care_date, circle, t);
  const taken = body.takenAt ? Date.parse(body.takenAt) : Date.parse(old.taken_at);
  if (Number.isNaN(taken) || taken > t + 60_000) {
    throw new AppError('invalid_input', { fields: ['takenAt'] });
  }
  const takenAt = new Date(Math.min(taken, t)).toISOString();
  const day = careDate(takenAt, circle.time_zone);
  checkEditable(day, circle, t);
  const dose = old.dose && !old.dose.undone_at ? old.dose : null;
  if (dose && day !== old.care_date) {
    throw new AppError(
      'invalid_input',
      { fields: ['takenAt'] },
      'This entry completed a scheduled dose, so it stays on that day.',
    );
  }

  const v: Values = {
    systolic: null,
    diastolic: null,
    pulse: null,
    volume_ml: null,
    value: null,
    note: null,
    taken_at: takenAt,
    care_date: day,
  };
  if (body.kind === 'bp') {
    const pulse = body.pulse ?? null;
    checkBp(body.systolic, body.diastolic, pulse);
    Object.assign(v, { systolic: body.systolic, diastolic: body.diastolic, pulse });
  } else if (body.kind === 'urine') {
    const p = urineProblem(body.volumeMl);
    if (p) throw new AppError('invalid_input', { fields: ['volumeMl'] }, p);
    v.volume_ml = body.volumeMl;
  } else {
    // 012 FR-1107: the entry keeps the unit it was saved with; FR-1112: the limits in force then.
    const versions =
      (await loadItems(db, circle.id)).find((i) => i.id === old.item_id)?.versions ?? [];
    const then = versionAt(versions, Date.parse(old.taken_at)) ?? versions[0];
    const range = then?.range ?? null;
    checkNote(optionalText(body.note), { name: then?.name ?? '', unit: old.unit }); // 004 FR-351
    const p = valueProblem(body.value, old.unit, old.unit ? range : null);
    if (p) throw new AppError('invalid_input', { fields: ['value'] }, p);
    v.value = old.unit ? body.value : null;
    // IMP-187 (013 FR-1306): moving an as-needed dose to another time is checked like a new one.
    const limits = versionAt(versions, Date.parse(takenAt))?.asNeeded;
    if (limits && takenAt !== old.taken_at && !body.confirmed && old.item_id) {
      const { check } = await asNeededNear(
        db,
        old.item_id,
        limits,
        Date.parse(takenAt),
        day,
        circle.time_zone,
        old.id,
      );
      if (check) {
        const name = versionAt(versions, Date.parse(takenAt))?.name ?? 'It';
        throw new AppError(
          'as_needed_check',
          { check },
          `${name}: ${checkText(check, t, circle.time_zone)}`,
        );
      }
    }
  }
  // 004 FR-320 / 012 FR-1105: the note is replaced with what was typed; empty removes it.
  v.note = optionalText(body.note);

  const id = crypto.randomUUID();
  const ts = nowIso();
  const ids = { id, circle: circle.id, me: me.id, ts };
  let res: D1Result[];
  try {
    res = await db.batch([
      db
        .prepare(
          `UPDATE ${old.table} SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL`,
        )
        .bind(ts, me.id, old.id),
      ...(dose
        ? [
            db
              .prepare(
                `UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL
                 AND EXISTS (SELECT 1 FROM ${old.table} WHERE id = ? AND removed_at = ? AND removed_by = ?)`,
              )
              .bind(ts, me.id, dose.id, old.id, ts, me.id),
          ]
        : []),
      insertCopy(db, old, v, ids, 'edit'),
      ...(dose ? [regive(db, old, dose, id, takenAt, ids)] : []),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('measurement_gone');
    throw err;
  }
  if (!res[0]!.meta.changes) throw new AppError('measurement_gone');
  if (body.kind === 'bp') {
    const { systolic, diastolic } = body;
    await alertIfOver(writerOf(c), { id, systolic, diastolic, takenAt }, t, old.id);
  }
  notify(c, circle.id);
  return c.json(await asMeasurement(db, circle.id, old, v, id, me.name), 200);
}
