import { Hono } from 'hono';
import { optionalText } from '../../shared/schedule';
import { doseBody, doseTimeBody, giveAllBody } from '../../shared/schemas';
import {
  band,
  canGiveAll,
  EARLY_CONFIRM_MIN,
  givenAtProblem,
  isHighAlert,
  lastGivenOf,
  type Dose,
} from '../../shared/today';
import type { GiveAllResult, TodayBody } from '../../shared/types';
import { HORIZON_MS, sweepAgeMin } from '../../shared/alerts';
import { addDays, careDate } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { notify } from '../lib/hub';
import { AppError, readBody } from '../lib/http';
import { currentSessionHash, readAhead, requireCookie, type AppEnv } from '../lib/session';
import {
  buildDoses,
  doseFromRows,
  doseTaken,
  dosesFor,
  findDose,
  liveRecords,
  liveRecordsStmt,
  recordsBeside,
  loadItems,
  type RecordRow,
} from '../lib/today';
import { checkEditable } from '../lib/history';
import { dayMeasurements } from './measurements';
import { snoozesSince } from '../lib/alerts';

export const today = new Hono<AppEnv>();
// Only its own paths: it is mounted at /api, so '*' would catch unknown routes too.
// NFR-208 (IMP-093): /today, /doses, /doses/:id/undo and /doses/:id/time check the session with
// readAhead (alongside their reads), so they do not use the requireSession middleware. Every
// route here calls readAhead before anything else.

// FR-201, FR-202, FR-207
today.get('/today', async (c) => {
  const t = now().getTime();
  const since = new Date(t - 2 * 86_400_000).toISOString();
  // FR-221: every query in one round, and the items loaded once for both days. NFR-208: that
  // round is also the sign-in check's. This phone's mutes are found through its session hash,
  // which the signed cookie gives before the member is known.
  const sessionHash = await currentSessionHash(c);
  const {
    auth: { circle },
    result: [doses, readings, before, snoozes, mutes],
  } = await readAhead(c, (circle) => {
    const date = careDate(t, circle.time_zone);
    const items = loadItems(c.env.DB, circle.id);
    return Promise.all([
      dosesFor(c.env.DB, circle, date, t, items),
      dayMeasurements(c.env.DB, circle, date, t),
      dosesFor(c.env.DB, circle, addDays(date, -1), t, items),
      snoozesSince(c.env.DB, circle.id, since),
      c.env.DB.prepare(
        `SELECT a.item_id, a.scheduled_at FROM alert_mute a
           JOIN session s ON s.member_id = a.member_id
          WHERE s.id_hash = ? AND a.scheduled_at >= ?`,
      )
        .bind(sessionHash, since)
        .all<{ item_id: string; scheduled_at: string }>(),
    ]);
  });
  const date = careDate(t, circle.time_zone);
  // FR-217: yesterday's doses still inside the alert window stay on Today (marked or not, so a
  // tap there shows its result), because their alerts are still going out. FR-259 (owner
  // 2026-12-24): after that a dose never marked is on yesterday's History day only.
  const lateOnes = before.filter((d) => t - Date.parse(d.at) <= HORIZON_MS);
  const muted = new Set(mutes.results.map((m) => `${m.item_id}|${m.scheduled_at}`));
  for (const d of [...lateOnes, ...doses]) {
    const k = `${d.itemId}|${d.at}`;
    const s = snoozes.get(k);
    d.snooze = s && Date.parse(s.until) > t && !d.record ? s : null;
    d.muted = muted.has(k);
    // FR-273 (IMP-136): a high-alert item's early-give check names its last dose.
    if (isHighAlert(d)) d.lastGiven = lastGivenOf(d.itemId, [...before, ...doses]);
  }
  if (!circle.app_url) {
    await c.env.DB.prepare('UPDATE circle SET app_url = ? WHERE id = ?')
      .bind(new URL(c.req.url).origin, circle.id)
      .run();
  }
  const body: TodayBody = {
    ...readings,
    date,
    timeZone: circle.time_zone,
    now: new Date(t).toISOString(),
    doses,
    yesterday: lateOnes.length ? { date: addDays(date, -1), doses: lateOnes } : null,
    band: band(doses, lateOnes),
    sweepAgeMin: sweepAgeMin(circle.last_sweep_at, t), // 005 NFR-403
  };
  return c.json(body);
});

/** 003 FR-284: refuses a picked given time that cannot be right, saying why, as the sheet does. */
function checkGivenAt(
  dose: Dose,
  date: string,
  givenAt: number,
  circle: { time_zone: string },
  t: number,
): void {
  const problem = givenAtProblem(dose, date, givenAt, circle.time_zone, t);
  if (problem) throw new AppError('invalid_input', { fields: ['givenAt'] }, problem);
}

// FR-203, FR-204, FR-206, FR-211, FR-212
today.post('/doses', async (c) => {
  await requireCookie(c);
  const body = await readBody(c, doseBody);
  const t = now().getTime();
  // NFR-208: the dose is looked up in the sign-in check's round trip; nothing is written until
  // the session is confirmed.
  const {
    auth: { circle, member: me },
    result: { dose, date, items },
  } = await readAhead(c, (circle) => findDose(c.env.DB, circle, body.itemId, body.at, t));
  if (date > careDate(t, circle.time_zone)) throw new AppError('dose_unknown');
  checkEditable(date, circle, t); // 008 FR-707
  // 012 FR-1104: a custom item with a unit is marked by saving its number.
  if (body.status === 'given' && dose.kind === 'custom' && dose.unit) {
    throw new AppError('invalid_input', { fields: ['value'] }, `Enter the number in ${dose.unit}.`);
  }

  let givenAt: string | null = null;
  if (body.status === 'given') {
    const g = body.givenAt ? Date.parse(body.givenAt) : t;
    // FR-284: only a picked time has limits; "given now" is as early as the person confirmed.
    if (body.givenAt) checkGivenAt(dose, date, g, circle, t);
    givenAt = new Date(Math.min(g, t)).toISOString();
  }

  const id = crypto.randomUUID();
  let records: RecordRow[];
  try {
    // NFR-208: the write and its read-back in one batch (one round trip, one transaction).
    const [, back] = await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO dose_record
        (id, circle_id, item_id, scheduled_at, care_date, status, reason, given_at, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id,
        circle.id,
        dose.itemId,
        dose.at,
        date,
        body.status,
        body.status === 'skipped' ? optionalText(body.reason) : null,
        givenAt,
        me.id,
        nowIso(),
      ),
      liveRecordsStmt(c.env.DB, circle.id, date),
    ]);
    records = back!.results as RecordRow[];
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw await doseTaken(c.env.DB, circle, dose.itemId, dose.at);
  }
  notify(c, circle.id);
  return c.json(doseFromRows(items, records, circle, dose.itemId, dose.at, date, t), 201);
});

// 003 FR-276 (D-030): Give all for one time. Each dose gets its own record (its own Undo); a dose
// someone else marked meanwhile is left as theirs and named in the answer.
today.post('/doses/all', async (c) => {
  await requireCookie(c);
  const body = await readBody(c, giveAllBody);
  const t = now().getTime();
  const first = Date.parse(body.doses[0]!.at);
  if (Number.isNaN(first) || body.doses.some((d) => Date.parse(d.at) !== first)) {
    throw new AppError('invalid_input', { fields: ['doses'] });
  }
  const {
    auth: { circle, member: me },
    result: { date, items, records },
  } = await readAhead(c, async (circle) => {
    const date = careDate(first, circle.time_zone);
    const [items, records] = await Promise.all([
      loadItems(c.env.DB, circle.id),
      liveRecords(c.env.DB, circle.id, date),
    ]);
    return { date, items, records };
  });
  if (date > careDate(t, circle.time_zone)) throw new AppError('dose_unknown');
  checkEditable(date, circle, t); // 008 FR-707
  const listed = buildDoses(items, records, circle, date, t);
  const ids = [...new Set(body.doses.map((d) => d.itemId))];
  if (ids.length !== body.doses.length) throw new AppError('invalid_input', { fields: ['doses'] });
  const doses = ids.map((id) => {
    const d = listed.find((x) => x.itemId === id && Date.parse(x.at) === first);
    if (!d) throw new AppError('dose_unknown');
    return d;
  });
  // Already marked ones are reported below; anything else must be safe to give together.
  // IMP-171: the same rule the row applies (FR-276): due, not well early, and not one of
  // yesterday's doses left "Not marked" (those are marked one by one, on their own day).
  const today = careDate(t, circle.time_zone);
  const tooEarly = first - t >= EARLY_CONFIRM_MIN * 60_000;
  const missed = date < today && t - first > HORIZON_MS;
  if (doses.some((d) => !d.record && (tooEarly || missed || !canGiveAll(d)))) {
    throw new AppError('invalid_input', { fields: ['doses'] }, 'Mark these one by one.');
  }
  let givenAt = new Date(t).toISOString();
  if (body.givenAt) {
    const g = Date.parse(body.givenAt);
    // One time for all of them: right for each (one may have been moved here).
    for (const d of doses) checkGivenAt(d, date, g, circle, t);
    givenAt = new Date(Math.min(g, t)).toISOString();
  }
  const ts = nowIso();
  const mine = new Map(doses.filter((d) => !d.record).map((d) => [d.itemId, crypto.randomUUID()]));
  const back = await c.env.DB.batch([
    // INSERT OR IGNORE: the live-record index turns a dose marked meanwhile into a no-op.
    ...doses
      .filter((d) => mine.has(d.itemId))
      .map((d) =>
        c.env.DB.prepare(
          `INSERT OR IGNORE INTO dose_record
            (id, circle_id, item_id, scheduled_at, care_date, status, reason, given_at, recorded_by, recorded_at)
           VALUES (?, ?, ?, ?, ?, 'given', NULL, ?, ?, ?)`,
        ).bind(mine.get(d.itemId)!, circle.id, d.itemId, d.at, date, givenAt, me.id, ts),
      ),
    liveRecordsStmt(c.env.DB, circle.id, date),
  ]);
  const rows = back.at(-1)!.results as RecordRow[];
  if (mine.size) notify(c, circle.id);
  const after = doses.map((d) => doseFromRows(items, rows, circle, d.itemId, d.at, date, t));
  const result: GiveAllResult = {
    doses: after,
    // IMP-171: a repeat of the caller's own Give all (a double tap, a retry) is not "someone
    // else marked it": their own given records are left out.
    alreadyMarked: after
      .filter(
        (d) =>
          d.record &&
          d.record.id !== mine.get(d.itemId) &&
          !(d.record.byId === me.id && d.record.status === 'given'),
      )
      .map((d) => ({
        itemId: d.itemId,
        name: d.name,
        hhmm: d.hhmm,
        by: d.record!.by,
        status: d.record!.status,
      })),
  };
  const wrote = after.some((d) => d.record && d.record.id === mine.get(d.itemId));
  return c.json(result, wrote ? 201 : 200);
});

// FR-205
today.post('/doses/:id/undo', async (c) => {
  const t = now().getTime();
  // NFR-208: the record and the items are read in the sign-in check's round trip.
  const {
    auth: { circle, member },
    result: [rec, items],
  } = await readAhead(c, (circle) =>
    Promise.all([
      c.env.DB.prepare(
        'SELECT item_id, scheduled_at, care_date, undone_at FROM dose_record WHERE id = ? AND circle_id = ?',
      )
        .bind(c.req.param('id'), circle.id)
        .first<{
          item_id: string;
          scheduled_at: string;
          care_date: string;
          undone_at: string | null;
        }>(),
      loadItems(c.env.DB, circle.id),
    ]),
  );
  if (!rec) throw new AppError('record_gone');
  checkEditable(rec.care_date, circle, t); // 008 FR-706
  const ts = nowIso();
  const me = member.id;
  const [res, , , back] = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
    ).bind(ts, me, c.req.param('id')),
    // 012: undoing a custom dose also removes the entry that completed it (kept, marked removed),
    // only if the line above undid it now (not a stale tap on an entry a time change replaced).
    // FR-262 (review finding 9): and a BP check's reading, so recording it again is no duplicate.
    c.env.DB.prepare(
      `UPDATE custom_entry SET removed_at = ?, removed_by = ?
       WHERE removed_at IS NULL AND id = (SELECT entry_id FROM dose_record WHERE id = ?
         AND undone_at = ? AND undone_by = ?)`,
    ).bind(ts, me, c.req.param('id'), ts, me),
    c.env.DB.prepare(
      `UPDATE measurement SET removed_at = ?, removed_by = ?
       WHERE removed_at IS NULL AND id = (SELECT measurement_id FROM dose_record WHERE id = ?
         AND undone_at = ? AND undone_by = ?)`,
    ).bind(ts, me, c.req.param('id'), ts, me),
    // NFR-208: the read-back rides in the same batch.
    liveRecordsStmt(c.env.DB, circle.id, rec.care_date),
  ]);
  if (!res!.meta.changes) throw new AppError('record_gone');
  notify(c, circle.id);
  // FR-240: the undo is saved; never answer dose_unknown now.
  const records = back!.results as RecordRow[];
  return c.json(
    doseFromRows(items, records, circle, rec.item_id, rec.scheduled_at, rec.care_date, t),
  );
});

// FR-216: change the time of a given dose in one step.
today.post('/doses/:id/time', async (c) => {
  await requireCookie(c);
  const body = await readBody(c, doseTimeBody);
  const t = now().getTime();
  const db = c.env.DB;
  // NFR-208: the record and the items are read in the sign-in check's round trip.
  const {
    auth: { circle, member: me },
    result: [rec, items, beside],
  } = await readAhead(c, (circle) =>
    Promise.all([
      db
        .prepare(
          `SELECT id, item_id, scheduled_at, care_date, status, given_at, undone_at, measurement_id, entry_id
           FROM dose_record WHERE id = ? AND circle_id = ?`,
        )
        .bind(c.req.param('id'), circle.id)
        .first<{
          id: string;
          item_id: string;
          scheduled_at: string;
          care_date: string;
          status: 'given' | 'skipped';
          given_at: string | null;
          undone_at: string | null;
          measurement_id: string | null;
          entry_id: string | null;
        }>(),
      loadItems(db, circle.id),
      recordsBeside(db, circle.id, c.req.param('id')),
    ]),
  );
  if (!rec || rec.undone_at) throw new AppError('record_gone');
  if (rec.status !== 'given') throw new AppError('invalid_input', { fields: ['givenAt'] });
  // FR-216 (IMP-353): a dose a reading completed has the reading's time; it is changed there.
  if (rec.measurement_id || rec.entry_id) {
    throw new AppError(
      'invalid_input',
      { fields: ['givenAt'] },
      'Change the time of its reading instead.',
    );
  }
  checkEditable(rec.care_date, circle, t);
  const g = Date.parse(body.givenAt);
  const dose = doseFromRows(
    items,
    beside.results,
    circle,
    rec.item_id,
    rec.scheduled_at,
    rec.care_date,
    t,
  );
  checkGivenAt(dose, rec.care_date, g, circle, t);
  const givenAt = new Date(Math.min(g, t)).toISOString();
  const ts = nowIso();
  const [res, , back] = await db.batch([
    db
      .prepare(
        'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
      )
      .bind(ts, me.id, rec.id),
    // Only if the line above undid it now (not a parallel undo from another phone).
    db
      .prepare(
        `INSERT INTO dose_record
          (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at, measurement_id, entry_id)
         SELECT ?, ?, ?, ?, ?, 'given', ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM dose_record WHERE id = ? AND undone_at = ? AND undone_by = ?)`,
      )
      .bind(
        crypto.randomUUID(),
        circle.id,
        rec.item_id,
        rec.scheduled_at,
        rec.care_date,
        givenAt,
        me.id,
        ts,
        rec.measurement_id,
        rec.entry_id,
        rec.id,
        ts,
        me.id,
      ),
    // NFR-208: the read-back rides in the same batch.
    liveRecordsStmt(db, circle.id, rec.care_date),
  ]);
  if (!res!.meta.changes) throw new AppError('record_gone');
  notify(c, circle.id);
  const records = back!.results as RecordRow[];
  return c.json(
    doseFromRows(items, records, circle, rec.item_id, rec.scheduled_at, rec.care_date, t),
  );
});
