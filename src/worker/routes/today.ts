import { Hono } from 'hono';
import { optionalText } from '../../shared/schedule';
import { doseBody, doseTimeBody } from '../../shared/schemas';
import { band } from '../../shared/today';
import type { TodayBody } from '../../shared/types';
import { HORIZON_MS } from '../../shared/alerts';
import { addDays, careDate, localToUtc } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { notify } from '../lib/hub';
import { AppError, readBody } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';
import { doseAfterWrite, doseTaken, dosesFor, findDose, loadItems } from '../lib/today';
import { checkEditable } from '../lib/history';
import { dayMeasurements } from './measurements';
import { snoozesSince } from '../lib/alerts';

export const today = new Hono<AppEnv>();
// Only its own paths: it is mounted at /api, so '*' would catch unknown routes too.
today.use('/today', requireSession);
today.use('/doses', requireSession);
today.use('/doses/*', requireSession);

// FR-201, FR-202, FR-207
today.get('/today', async (c) => {
  const circle = c.get('circle');
  const t = now().getTime();
  const date = careDate(t, circle.time_zone);
  const since = new Date(t - 2 * 86_400_000).toISOString();
  // FR-221: every query in one round, and the items loaded once for both days.
  const items = loadItems(c.env.DB, circle.id);
  const [doses, readings, before, snoozes, mutes] = await Promise.all([
    dosesFor(c.env.DB, circle, date, t, items),
    dayMeasurements(c.env.DB, circle, date, t),
    dosesFor(c.env.DB, circle, addDays(date, -1), t, items),
    snoozesSince(c.env.DB, circle.id, since),
    c.env.DB.prepare(
      'SELECT item_id, scheduled_at FROM alert_mute WHERE member_id = ? AND scheduled_at >= ?',
    )
      .bind(c.get('member').id, since)
      .all<{ item_id: string; scheduled_at: string }>(),
  ]);
  // FR-217: yesterday's doses still inside the alert window stay on Today (marked or not, so a
  // tap there shows its result), because their alerts are still going out.
  const lateOnes = before.filter((d) => t - Date.parse(d.at) <= HORIZON_MS);
  const muted = new Set(mutes.results.map((m) => `${m.item_id}|${m.scheduled_at}`));
  for (const d of [...lateOnes, ...doses]) {
    const k = `${d.itemId}|${d.at}`;
    const s = snoozes.get(k);
    d.snooze = s && Date.parse(s.until) > t && !d.record ? s : null;
    d.muted = muted.has(k);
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
  };
  return c.json(body);
});

// FR-203, FR-204, FR-206, FR-211, FR-212
today.post('/doses', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const body = await readBody(c, doseBody);
  const t = now().getTime();
  const { dose, date } = await findDose(c.env.DB, circle, body.itemId, body.at, t);
  if (date > careDate(t, circle.time_zone)) throw new AppError('dose_unknown');
  checkEditable(date, circle, t); // 008 FR-707
  // 012 FR-1104: a custom item with a unit is marked by saving its number.
  if (body.status === 'given' && dose.kind === 'custom' && dose.unit) {
    throw new AppError('invalid_input', { fields: ['value'] }, `Enter the number in ${dose.unit}.`);
  }

  let givenAt: string | null = null;
  if (body.status === 'given') {
    const g = body.givenAt ? Date.parse(body.givenAt) : t;
    const dayStart = localToUtc(date, '00:00', circle.time_zone);
    if (Number.isNaN(g) || g > t + 60_000 || g < dayStart) {
      throw new AppError('invalid_input', { fields: ['givenAt'] });
    }
    givenAt = new Date(Math.min(g, t)).toISOString();
  }

  const id = crypto.randomUUID();
  try {
    await c.env.DB.prepare(
      `INSERT INTO dose_record
        (id, circle_id, item_id, scheduled_at, care_date, status, reason, given_at, recorded_by, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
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
      )
      .run();
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw await doseTaken(c.env.DB, circle, dose.itemId, dose.at);
  }
  notify(c, circle.id);
  return c.json(await doseAfterWrite(c.env.DB, circle, dose.itemId, dose.at, date, t), 201);
});

// FR-205
today.post('/doses/:id/undo', async (c) => {
  const circle = c.get('circle');
  const t = now().getTime();
  const rec = await c.env.DB.prepare(
    'SELECT item_id, scheduled_at, care_date, undone_at FROM dose_record WHERE id = ? AND circle_id = ?',
  )
    .bind(c.req.param('id'), circle.id)
    .first<{
      item_id: string;
      scheduled_at: string;
      care_date: string;
      undone_at: string | null;
    }>();
  if (!rec) throw new AppError('record_gone');
  checkEditable(rec.care_date, circle, t); // 008 FR-706
  const ts = nowIso();
  const me = c.get('member').id;
  const [res] = await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE dose_record SET undone_at = ?, undone_by = ? WHERE id = ? AND undone_at IS NULL',
    ).bind(ts, me, c.req.param('id')),
    // 012: undoing a custom dose also removes the entry that completed it (kept, marked removed).
    c.env.DB.prepare(
      `UPDATE custom_entry SET removed_at = ?, removed_by = ?
       WHERE removed_at IS NULL AND id = (SELECT entry_id FROM dose_record WHERE id = ?)`,
    ).bind(ts, me, c.req.param('id')),
  ]);
  if (!res!.meta.changes) throw new AppError('record_gone');
  notify(c, circle.id);
  // FR-240: the undo is saved; never answer dose_unknown now.
  return c.json(
    await doseAfterWrite(c.env.DB, circle, rec.item_id, rec.scheduled_at, rec.care_date, t),
  );
});

// FR-216: change the time of a given dose in one step.
today.post('/doses/:id/time', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const body = await readBody(c, doseTimeBody);
  const t = now().getTime();
  const db = c.env.DB;
  const rec = await db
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
    }>();
  if (!rec || rec.undone_at) throw new AppError('record_gone');
  if (rec.status !== 'given') throw new AppError('invalid_input', { fields: ['givenAt'] });
  checkEditable(rec.care_date, circle, t);
  const g = Date.parse(body.givenAt);
  const dayStart = localToUtc(rec.care_date, '00:00', circle.time_zone);
  if (Number.isNaN(g) || g > t + 60_000 || g < dayStart) {
    throw new AppError('invalid_input', { fields: ['givenAt'] });
  }
  const givenAt = new Date(Math.min(g, t)).toISOString();
  const ts = nowIso();
  const [res] = await db.batch([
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
  ]);
  if (!res!.meta.changes) throw new AppError('record_gone');
  notify(c, circle.id);
  return c.json(await doseAfterWrite(db, circle, rec.item_id, rec.scheduled_at, rec.care_date, t));
});
