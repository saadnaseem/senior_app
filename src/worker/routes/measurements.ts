import { Hono } from 'hono';
import {
  bpProblem,
  urineProblem,
  valueProblem,
  type LogItem,
  type Measurement,
} from '../../shared/measurements';
import { optionalText, versionAt } from '../../shared/schedule';
import { measurementBody } from '../../shared/schemas';
import { addDays, careDate, localToUtc } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { requireSession, type AppEnv } from '../lib/session';
import { doseTaken, findDose, loadItems } from '../lib/today';
import { checkEditable } from '../lib/history';

export const measurements = new Hono<AppEnv>();
measurements.use('*', requireSession);

interface Row {
  id: string;
  kind: 'bp' | 'urine';
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volume_ml: number | null;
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
        `SELECT x.id, x.kind, x.systolic, x.diastolic, x.pulse, x.volume_ml, x.taken_at, m.name AS by_name
       FROM measurement x JOIN member m ON m.id = x.recorded_by
       WHERE x.circle_id = ? AND x.care_date = ? AND x.removed_at IS NULL
       ORDER BY x.taken_at, x.rowid`,
      )
      .bind(circleId, date)
      .all<Row>(),
    // Entries that completed a dose show on that dose's row, not here.
    db
      .prepare(
        `SELECT e.id, e.item_id, e.value, e.unit, e.note, e.taken_at, m.name AS by_name
         FROM custom_entry e JOIN member m ON m.id = e.recorded_by
         WHERE e.circle_id = ? AND e.care_date = ? AND e.removed_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM dose_record r WHERE r.entry_id = e.id)
         ORDER BY e.taken_at, e.rowid`,
      )
      .bind(circleId, date)
      .all<EntryRow>(),
    loadItems(db, circleId),
  ]);
  const all = results.map(toMeasurement);
  const urine = all.filter((m) => m.kind === 'urine');
  // FR-1103: custom items with no times in force on this day, plus any with entries.
  const end = Math.min(t, localToUtc(addDays(date, 1), '00:00', circle.time_zone) - 1);
  const logs: LogItem[] = [];
  for (const item of items) {
    if (item.kind !== 'custom') continue;
    const entries = custom.results.filter((e) => e.item_id === item.id);
    const v = versionAt(item.versions, end);
    const anytime = v !== null && v.times.length === 0;
    if (!anytime && entries.length === 0) continue;
    const name = (v ?? item.versions.at(-1)!).name;
    logs.push({
      itemId: item.id,
      name,
      unit: v ? v.unit : (item.versions.at(-1)?.unit ?? null),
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

// FR-301, FR-302, FR-305, FR-306, FR-308
measurements.post('/', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const body = await readBody(c, measurementBody);
  const t = now().getTime();
  const taken = body.takenAt ? Date.parse(body.takenAt) : t;
  if (Number.isNaN(taken) || taken > t + 60_000) {
    throw new AppError('invalid_input', { fields: ['takenAt'] });
  }
  const takenAt = new Date(Math.min(taken, t)).toISOString();
  // 008 FR-706: any day in the correction window; the entry counts on the day it was taken.
  const today = careDate(takenAt, circle.time_zone);
  checkEditable(today, circle, t);

  const id = crypto.randomUUID();
  const ts = nowIso();
  if (body.kind === 'custom') {
    // 012 FR-1104 – FR-1107: the item must exist then; its unit at that moment is copied in.
    const item = (await loadItems(c.env.DB, circle.id)).find(
      (i) => i.id === body.itemId && i.kind === 'custom',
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
    const problem = valueProblem(body.value, v.unit);
    if (problem) throw new AppError('invalid_input', { fields: ['value'] }, problem);
    const note = optionalText(body.note);
    const entry = c.env.DB.prepare(
      `INSERT INTO custom_entry
        (id, circle_id, item_id, value, unit, note, taken_at, care_date, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, circle.id, item.id, body.value, v.unit, note, takenAt, today, me.id, ts);
    if (!body.dose) {
      await entry.run();
    } else {
      // FR-1104: the entry completes a scheduled dose of this item, atomically.
      const { dose, date } = await findDose(c.env.DB, circle, body.dose.itemId, body.dose.at, t);
      if (dose.itemId !== item.id || date !== today) throw new AppError('dose_unknown');
      try {
        await c.env.DB.batch([
          entry,
          c.env.DB.prepare(
            `INSERT INTO dose_record
              (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, entry_id)
             VALUES (?, ?, ?, ?, ?, 'given', ?, ?, ?, ?)`,
          ).bind(crypto.randomUUID(), circle.id, item.id, dose.at, date, takenAt, me.id, ts, id),
        ]);
      } catch (err) {
        if (isUniqueViolation(err)) throw await doseTaken(c.env.DB, circle, dose.itemId, dose.at);
        throw err;
      }
    }
    await notify(c.env, circle.id);
    return c.json(
      toEntry(
        {
          id,
          item_id: item.id,
          value: body.value,
          unit: v.unit,
          note,
          taken_at: takenAt,
          by_name: me.name,
        },
        v.name,
      ),
      201,
    );
  }
  const insert = c.env.DB.prepare(
    `INSERT INTO measurement
      (id, circle_id, kind, systolic, diastolic, pulse, volume_ml, taken_at, care_date, recorded_by, recorded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  if (body.kind === 'urine') {
    const problem = urineProblem(body.volumeMl);
    if (problem) throw new AppError('invalid_input', { fields: ['volumeMl'] }, problem);
    await insert
      .bind(id, circle.id, 'urine', null, null, null, body.volumeMl, takenAt, today, me.id, ts)
      .run();
  } else {
    const pulse = body.pulse ?? null;
    const problem = bpProblem(body.systolic, body.diastolic, pulse);
    if (problem) throw new AppError('invalid_input', { fields: [problem.field] }, problem.message);
    const row = insert.bind(
      id,
      circle.id,
      'bp',
      body.systolic,
      body.diastolic,
      pulse,
      null,
      takenAt,
      today,
      me.id,
      ts,
    );
    if (!body.dose) {
      await row.run();
    } else {
      // FR-305: the reading completes a scheduled BP check, atomically.
      const { dose, date } = await findDose(c.env.DB, circle, body.dose.itemId, body.dose.at, t);
      if (dose.kind !== 'bp' || date !== today) throw new AppError('dose_unknown');
      try {
        await c.env.DB.batch([
          row,
          c.env.DB.prepare(
            `INSERT INTO dose_record
              (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, measurement_id)
             VALUES (?, ?, ?, ?, ?, 'given', ?, ?, ?, ?)`,
          ).bind(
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
        if (isUniqueViolation(err)) throw await doseTaken(c.env.DB, circle, dose.itemId, dose.at);
        throw err;
      }
    }
  }
  await notify(c.env, circle.id);
  return c.json(
    toMeasurement({
      id,
      kind: body.kind,
      systolic: body.kind === 'bp' ? body.systolic : null,
      diastolic: body.kind === 'bp' ? body.diastolic : null,
      pulse: body.kind === 'bp' ? (body.pulse ?? null) : null,
      volume_ml: body.kind === 'urine' ? body.volumeMl : null,
      taken_at: takenAt,
      by_name: me.name,
    }),
    201,
  );
});

// FR-307
measurements.delete('/:id', async (c) => {
  const circle = c.get('circle');
  const entry = await c.env.DB.prepare(
    'SELECT care_date, removed_at FROM custom_entry WHERE id = ? AND circle_id = ?',
  )
    .bind(c.req.param('id'), circle.id)
    .first<{ care_date: string; removed_at: string | null }>();
  if (entry) {
    // 012 FR-1106: kept and marked removed; a dose it completed opens again.
    if (entry.removed_at) throw new AppError('measurement_gone');
    checkEditable(entry.care_date, circle, now().getTime());
    const ts = nowIso();
    const me = c.get('member').id;
    const res = await c.env.DB.batch([
      c.env.DB.prepare(
        'UPDATE custom_entry SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL',
      ).bind(ts, me, c.req.param('id')),
      c.env.DB.prepare(
        'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE entry_id = ? AND undone_at IS NULL',
      ).bind(ts, me, c.req.param('id')),
    ]);
    if (!res[0]!.meta.changes) throw new AppError('measurement_gone');
    await notify(c.env, circle.id);
    return c.json({ ok: true });
  }
  const row = await c.env.DB.prepare(
    'SELECT care_date, removed_at FROM measurement WHERE id = ? AND circle_id = ?',
  )
    .bind(c.req.param('id'), circle.id)
    .first<{ care_date: string; removed_at: string | null }>();
  if (!row || row.removed_at) throw new AppError('measurement_gone');
  checkEditable(row.care_date, circle, now().getTime()); // 008 FR-706
  const linked = await c.env.DB.prepare(
    'SELECT id FROM dose_record WHERE measurement_id = ? AND undone_at IS NULL',
  )
    .bind(c.req.param('id'))
    .first<{ id: string }>();
  const ts = nowIso();
  const me = c.get('member').id;
  const res = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE measurement SET removed_at = ?, removed_by = ? WHERE id = ? AND removed_at IS NULL',
    ).bind(ts, me, c.req.param('id')),
    // A BP check completed by this reading opens again.
    ...(linked
      ? [
          c.env.DB.prepare(
            'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
          ).bind(ts, me, linked.id),
        ]
      : []),
  ]);
  if (!res[0]!.meta.changes) throw new AppError('measurement_gone');
  await notify(c.env, circle.id);
  return c.json({ ok: true });
});
