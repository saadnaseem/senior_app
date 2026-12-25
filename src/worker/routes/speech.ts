import { Hono } from 'hono';
import { checkText, type AsNeededCheck } from '../../shared/asNeeded';
import { bpProblems, urineProblem, valueProblem } from '../../shared/measurements';
import { versionAt } from '../../shared/schedule';
import { speechReadBody, speechSaveBody } from '../../shared/schemas';
import { MAX_AUDIO_BYTES, SAME_MS, type Draft, type SpeechItem } from '../../shared/speech';
import { isTask } from '../../shared/speechDoses';
import { givenAtProblem, type Dose } from '../../shared/today';
import { addDays, careDate } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { checkEditable } from '../lib/history';
import { AppError, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { requireSession, type AppEnv } from '../lib/session';
import { readSpeech, speechFor } from '../lib/speech';
import { SpeechFailure } from '../lib/speech/types';
import { doseTaken, dosesFor, loadItems, undoStatements } from '../lib/today';
import { alertIfOver, asNeededNear, linkable, writerOf } from './measurements';

export const speech = new Hono<AppEnv>();
speech.use('*', requireSession);
speech.use('*', async (c, next) => {
  if (c.get('circle').speech_enabled !== 1 || !speechFor(c.env)) throw new AppError('speech_off');
  await next();
});

/** FR-1742: names one as-needed question, so a yes to it is not a yes to a later one. */
const checkId = (c: AsNeededCheck, near: number) => `${c.kind}|${c.last.takenAt}|${near}`;

const HOUR = 60 * 60_000;
/** NFR-1704. */
export const PER_MEMBER_HOUR = 20;
export const PER_CIRCLE_DAY = 100;
const MAX_BASE64 = Math.ceil(MAX_AUDIO_BYTES / 3) * 4;

/** Counts one read, and refuses it past the cap. The count and the check are one statement. */
async function countUse(db: D1Database, member: string, circle: string): Promise<void> {
  const t = now().getTime();
  const caps: [string, number, number][] = [
    [`member:${member}`, PER_MEMBER_HOUR, HOUR],
    [`circle:${circle}`, PER_CIRCLE_DAY, 24 * HOUR],
  ];
  for (const [key, limit, windowMs] of caps) {
    const row = await db
      .prepare(
        `INSERT INTO speech_use (key, uses, window_start) VALUES (?1, 1, ?2)
         ON CONFLICT(key) DO UPDATE SET
           uses = CASE WHEN window_start <= ?3 THEN 1 ELSE uses + 1 END,
           window_start = CASE WHEN window_start <= ?3 THEN ?2 ELSE window_start END
         RETURNING uses`,
      )
      .bind(key, new Date(t).toISOString(), new Date(t - windowMs).toISOString())
      .first<{ uses: number }>();
    if (row!.uses > limit) throw new AppError('speech_limit');
  }
}

/** FR-1734: the same values logged by anyone in the last 10 minutes. */
async function markSame(db: D1Database, circleId: string, drafts: Draft[], t: number) {
  const since = new Date(t - SAME_MS).toISOString();
  const [m, e] = await Promise.all([
    db
      .prepare(
        `SELECT x.kind, x.systolic, x.diastolic, x.volume_ml, x.taken_at, m.name AS by_name
         FROM measurement x JOIN member m ON m.id = x.recorded_by
         WHERE x.circle_id = ? AND x.recorded_at >= ? AND x.removed_at IS NULL`,
      )
      .bind(circleId, since)
      .all<{
        kind: string;
        systolic: number | null;
        diastolic: number | null;
        volume_ml: number | null;
        taken_at: string;
        by_name: string;
      }>(),
    db
      .prepare(
        `SELECT e.item_id, e.value, e.taken_at, m.name AS by_name
         FROM custom_entry e JOIN member m ON m.id = e.recorded_by
         WHERE e.circle_id = ? AND e.recorded_at >= ? AND e.removed_at IS NULL`,
      )
      .bind(circleId, since)
      .all<{ item_id: string; value: number | null; taken_at: string; by_name: string }>(),
  ]);
  for (const d of drafts) {
    const same =
      d.kind === 'custom'
        ? e.results.find((r) => r.item_id === d.itemId && r.value === d.value)
        : m.results.find(
            (r) =>
              r.kind === d.kind &&
              r.volume_ml === d.volumeMl &&
              r.systolic === d.systolic &&
              r.diastolic === d.diastolic,
          );
    if (same) d.same = { by: same.by_name, at: same.taken_at };
  }
}

// FR-1713, FR-1720 to FR-1727. Saves nothing.
speech.post('/read', async (c) => {
  if (Number(c.req.header('Content-Length') ?? 0) > MAX_BASE64 + 1000)
    throw new AppError('speech_too_big');
  const body = await readBody(c, speechReadBody);
  if ('audio' in body) {
    if (body.audio.length > MAX_BASE64) throw new AppError('speech_too_big');
    if (!/^audio\/(mp4|webm)\b/.test(body.type)) throw new AppError('speech_type');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(body.audio)) throw new AppError('invalid_input');
  }
  const circle = c.get('circle');
  await countUse(c.env.DB, c.get('member').id, circle.id);
  const t = now().getTime();
  // The same Other items Today offers (012, 003 FR-254).
  const load = loadItems(c.env.DB, circle.id);
  const date = careDate(t, circle.time_zone);
  const [all, today, yesterday] = await Promise.all([
    load,
    dosesFor(c.env.DB, circle, date, t, load),
    dosesFor(c.env.DB, circle, addDays(date, -1), t, load),
  ]);
  const prn = all.flatMap((i) => {
    const v = i.kind === 'medicine' ? versionAt(i.versions, t) : null;
    return v?.asNeeded
      ? [
          {
            itemId: i.id,
            name: v.name,
            doseText: v.doseText,
            limits: v.asNeeded,
            ...(v.highAlert == null ? {} : { highAlert: v.highAlert }),
          },
        ]
      : [];
  });
  const items: SpeechItem[] = all.flatMap((i) => {
    const v = i.kind === 'custom' ? versionAt(i.versions, t) : null;
    return v && (v.times.length === 0 || v.unit !== null)
      ? [{ itemId: i.id, name: v.name, unit: v.unit, range: v.range ?? null }]
      : [];
  });
  try {
    const world = { today, yesterday, prn, meId: c.get('member').id };
    const read = await readSpeech(c.env, body, items, circle.time_zone, world);
    await markSame(c.env.DB, circle.id, read.drafts, t);
    // FR-1742 (013 FR-1305): too soon, or the day's limit.
    for (const d of read.doses ?? []) {
      const p = d.at === null && !d.choices && prn.find((x) => x.itemId === d.itemId);
      if (!p) continue;
      const at = d.takenAt ? Date.parse(d.takenAt) : t;
      const day = careDate(at, circle.time_zone);
      const near = await asNeededNear(c.env.DB, p.itemId, p.limits, at, day, circle.time_zone);
      if (near.check) {
        d.check = checkText(near.check, t, circle.time_zone);
        d.checkId = checkId(near.check, near.count);
      }
    }
    return c.json(read);
  } catch (err) {
    if (!(err instanceof SpeechFailure)) throw err;
    // The reason is a code. What was said is never logged (NFR-1703).
    console.error(JSON.stringify({ event: 'speech_failed', reason: err.reason }));
    throw new AppError('speech_failed');
  }
});

// FR-1733, FR-1735: every reading or none, once.
speech.post('/save', async (c) => {
  const { requestId, entries } = await readBody(c, speechSaveBody);
  const circle = c.get('circle');
  const me = c.get('member');
  const db = c.env.DB;
  const t = now().getTime();
  const ts = nowIso();
  // The same Save again (a double tap, or its answer was lost): already saved. Looked up first:
  // a dose it marked would otherwise look like someone else's.
  const savedBefore = () =>
    db
      .prepare('SELECT 1 FROM speech_save WHERE member_id = ? AND request_id = ?')
      .bind(me.id, requestId)
      .first();
  if (await savedBefore()) return c.json({ saved: entries.length, again: true });
  const items = entries.some((e) => e.kind !== 'urine') ? await loadItems(db, circle.id) : [];
  const over: Parameters<typeof alertIfOver>[1][] = [];
  const rows: D1PreparedStatement[] = [];
  /** The dose each entry marks, to name it if someone marks it first (FR-1743). */
  const marks: { index: number; itemId: string; at: string }[] = [];
  const days = new Map<string, Promise<Dose[]>>();
  const doseAt = async (itemId: string, at: string, index: number) => {
    const day = careDate(at, circle.time_zone);
    if (day > careDate(t, circle.time_zone)) throw new AppError('dose_unknown', { index });
    checkEditable(day, circle, t);
    if (!days.has(day)) days.set(day, dosesFor(db, circle, day, t, Promise.resolve(items)));
    const dose = (await days.get(day)!).find(
      (d) => d.itemId === itemId && Date.parse(d.at) === Date.parse(at),
    );
    if (!dose) throw new AppError('dose_unknown', { index });
    return { dose, day };
  };
  const taken = async (itemId: string, at: string, index: number) => {
    const e = await doseTaken(db, circle, itemId, at);
    return new AppError('dose_taken', { ...e.extra, index }, e.message);
  };
  const mark = (
    index: number,
    { dose, day }: { dose: Dose; day: string },
    status: 'given' | 'skipped',
    givenAt: string | null,
    link: { measurement?: string; entry?: string } = {},
  ) => {
    if (marks.some((m) => m.itemId === dose.itemId && m.at === dose.at))
      throw new AppError('invalid_input', { index }, `${dose.name} is here twice.`);
    marks.push({ index, itemId: dose.itemId, at: dose.at });
    return db
      .prepare(
        `INSERT INTO dose_record
          (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, measurement_id, entry_id, via)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'voice')`,
      )
      .bind(
        crypto.randomUUID(),
        circle.id,
        dose.itemId,
        dose.at,
        day,
        status,
        givenAt,
        me.id,
        ts,
        link.measurement ?? null,
        link.entry ?? null,
      );
  };

  for (const [index, e] of entries.entries()) {
    const bad = (message?: string) => new AppError('invalid_input', { index }, message);
    if (e.kind === 'dose' && e.action !== 'given') {
      if (!e.at) throw bad();
      const found = await doseAt(e.itemId, e.at, index);
      if (e.action === 'skipped') {
        if (!isTask(found.dose)) throw bad();
        if (found.dose.record) throw await taken(e.itemId, e.at, index);
        rows.push(mark(index, found, 'skipped', null));
      } else {
        const r = found.dose.record;
        if (!r || r.id !== e.recordId) throw new AppError('record_gone', { index });
        rows.push(...undoStatements(db, r.id, me.id, ts));
      }
      continue;
    }
    if (e.takenAt === null) throw bad('When was it given?');
    const at = Date.parse(e.takenAt);
    if (at > t + 60_000) throw bad('That time has not happened yet.');
    const takenAt = new Date(Math.min(at, t)).toISOString();
    if (e.kind === 'dose' && e.at) {
      const found = await doseAt(e.itemId, e.at, index);
      if (!isTask(found.dose)) throw bad();
      if (found.dose.record) throw await taken(e.itemId, e.at, index);
      // 003 FR-284: "now" has no limits; a time said or picked does.
      const problem =
        t - at < 10 * 60_000
          ? null
          : givenAtProblem(found.dose, found.day, at, circle.time_zone, t);
      if (problem) throw bad(problem);
      rows.push(mark(index, found, 'given', takenAt));
      continue;
    }
    const day = careDate(takenAt, circle.time_zone);
    checkEditable(day, circle, t);
    const id = crypto.randomUUID();
    const check = e.kind !== 'dose' && e.kind !== 'urine' && e.dose ? e.dose : null;
    const ticks = check ? await doseAt(check.itemId, check.at, index) : null;
    if (ticks) {
      const { dose } = ticks;
      const fits =
        e.kind === 'bp' ? dose.kind === 'bp' : e.kind === 'custom' && dose.itemId === e.itemId;
      if (!fits || !linkable(dose.at, ticks.day, takenAt, day))
        throw new AppError('dose_unknown', { index });
      if (dose.record) throw await taken(dose.itemId, dose.at, index);
    }
    if (e.kind === 'custom' || e.kind === 'dose') {
      const wanted = e.kind === 'dose' ? 'medicine' : 'custom';
      const item = items.find((i) => i.id === e.itemId && i.kind === wanted);
      // As a typed entry (012): a time just before the item was added uses its first version.
      const first = item?.versions.find((x) => x.version === 1);
      const v = !item
        ? null
        : first && Date.parse(takenAt) < Date.parse(first.effectiveFrom)
          ? first
          : versionAt(item.versions, Date.parse(takenAt));
      if (!item || !v) throw new AppError('item_not_found', { index });
      if (e.kind === 'dose') {
        if (!v.asNeeded) throw new AppError('item_not_found', { index });
        const limits = v.asNeeded;
        const near = await asNeededNear(
          db,
          item.id,
          limits,
          Date.parse(takenAt),
          day,
          circle.time_zone,
        );
        if (near.check && e.confirmed !== checkId(near.check, near.count))
          throw new AppError(
            'as_needed_check',
            { index, checkId: checkId(near.check, near.count) },
            `${v.name}: ${checkText(near.check, t, circle.time_zone)}`,
          );
        // 013 IMP-186: another phone adding a dose meanwhile leaves taken_at empty, which the
        // table refuses, so nothing in this Save is written.
        rows.push(
          db
            .prepare(
              `INSERT INTO custom_entry
                (id, circle_id, item_id, value, unit, taken_at, care_date, recorded_by, recorded_at, via)
               VALUES (?, ?, ?, NULL, NULL,
                 CASE WHEN (SELECT COUNT(*) FROM custom_entry WHERE item_id = ? AND removed_at IS NULL
                   AND taken_at >= ? AND taken_at <= ?) = ? THEN ? END,
                 ?, ?, ?, 'voice')`,
            )
            .bind(
              id,
              circle.id,
              item.id,
              item.id,
              near.lo,
              near.hi,
              near.count,
              takenAt,
              day,
              me.id,
              ts,
            ),
        );
        continue;
      }
      // FR-1736 (012 FR-1114): never a number under a unit the card did not show.
      if (e.unit !== undefined && (e.unit ?? null) !== v.unit)
        throw new AppError('unit_changed', { index, unit: v.unit, range: v.range ?? null });
      const problem = valueProblem(e.value, v.unit, v.range ?? null);
      if (problem) throw bad(problem);
      rows.push(
        db
          .prepare(
            `INSERT INTO custom_entry
              (id, circle_id, item_id, value, unit, taken_at, care_date, recorded_by, recorded_at, via)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'voice')`,
          )
          .bind(id, circle.id, item.id, e.value, v.unit, takenAt, day, me.id, ts),
      );
      if (ticks) rows.push(mark(index, ticks, 'given', takenAt, { entry: id }));
      continue;
    }
    const bp = e.kind === 'bp' ? e : null;
    const ml = e.kind === 'urine' ? e.volumeMl : null;
    const problem = bp
      ? Object.values(bpProblems(bp.systolic, bp.diastolic, bp.pulse))[0]
      : urineProblem(ml);
    if (problem) throw bad(problem);
    if (bp) over.push({ id, systolic: bp.systolic, diastolic: bp.diastolic, takenAt });
    rows.push(
      db
        .prepare(
          `INSERT INTO measurement
            (id, circle_id, kind, systolic, diastolic, pulse, volume_ml, taken_at, care_date, recorded_by, recorded_at, via)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'voice')`,
        )
        .bind(
          id,
          circle.id,
          e.kind,
          bp?.systolic ?? null,
          bp?.diastolic ?? null,
          bp?.pulse ?? null,
          ml,
          takenAt,
          day,
          me.id,
          ts,
        ),
    );
    if (ticks) rows.push(mark(index, ticks, 'given', takenAt, { measurement: id }));
  }
  try {
    await db.batch([
      db
        .prepare('INSERT INTO speech_save (member_id, request_id, saved_at) VALUES (?, ?, ?)')
        .bind(me.id, requestId, ts),
      ...rows,
    ]);
  } catch (err) {
    if (await savedBefore()) return c.json({ saved: entries.length, again: true });
    // Someone marked one of them, or gave an as-needed dose, at this very moment.
    if (isUniqueViolation(err))
      for (const m of marks) {
        const e = await doseTaken(db, circle, m.itemId, m.at);
        if (e.extra.byId) throw await taken(m.itemId, m.at, m.index);
      }
    if (/NOT NULL constraint failed: custom_entry/i.test(String(err)))
      throw new AppError('conflict_retry');
    throw err;
  }
  for (const m of over) await alertIfOver(writerOf(c), m, t);
  notify(c, circle.id);
  return c.json({ saved: entries.length }, 201);
});
