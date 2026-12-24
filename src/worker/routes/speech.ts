import { Hono } from 'hono';
import { bpProblems, urineProblem, valueProblem } from '../../shared/measurements';
import { versionAt } from '../../shared/schedule';
import { speechReadBody, speechSaveBody } from '../../shared/schemas';
import { MAX_AUDIO_BYTES, SAME_MS, type Draft, type SpeechItem } from '../../shared/speech';
import { careDate } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { isUniqueViolation } from '../lib/db';
import { checkEditable } from '../lib/history';
import { AppError, readBody } from '../lib/http';
import { notify } from '../lib/hub';
import { requireSession, type AppEnv } from '../lib/session';
import { readSpeech, speechFor } from '../lib/speech';
import { SpeechFailure } from '../lib/speech/types';
import { loadItems } from '../lib/today';
import { alertIfOver } from './measurements';

export const speech = new Hono<AppEnv>();
speech.use('*', requireSession);
speech.use('*', async (c, next) => {
  if (c.get('circle').speech_enabled !== 1 || !speechFor(c.env)) throw new AppError('speech_off');
  await next();
});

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
  const items: SpeechItem[] = (await loadItems(c.env.DB, circle.id)).flatMap((i) => {
    const v = i.kind === 'custom' ? versionAt(i.versions, t) : null;
    return v && (v.times.length === 0 || v.unit !== null)
      ? [{ itemId: i.id, name: v.name, unit: v.unit, range: v.range ?? null }]
      : [];
  });
  try {
    const read = await readSpeech(c.env, body, items, circle.time_zone);
    await markSame(c.env.DB, circle.id, read.drafts, t);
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
  const items = entries.some((e) => e.kind === 'custom') ? await loadItems(db, circle.id) : [];
  const over: Parameters<typeof alertIfOver>[1][] = [];
  const rows = entries.map((e, index) => {
    const bad = (message?: string) => new AppError('invalid_input', { index }, message);
    const taken = Date.parse(e.takenAt);
    if (taken > t + 60_000) throw bad('That time has not happened yet.');
    const takenAt = new Date(Math.min(taken, t)).toISOString();
    const day = careDate(takenAt, circle.time_zone);
    checkEditable(day, circle, t);
    const id = crypto.randomUUID();
    if (e.kind === 'custom') {
      const item = items.find((i) => i.id === e.itemId && i.kind === 'custom');
      // As a typed entry (012): a time just before the item was added uses its first version.
      const first = item?.versions.find((x) => x.version === 1);
      const v = !item
        ? null
        : first && Date.parse(takenAt) < Date.parse(first.effectiveFrom)
          ? first
          : versionAt(item.versions, Date.parse(takenAt));
      if (!item || !v) throw new AppError('item_not_found', { index });
      // FR-1736 (012 FR-1114): never a number under a unit the card did not show.
      if (e.unit !== undefined && (e.unit ?? null) !== v.unit)
        throw new AppError('unit_changed', { index, unit: v.unit, range: v.range ?? null });
      const problem = valueProblem(e.value, v.unit, v.range ?? null);
      if (problem) throw bad(problem);
      return db
        .prepare(
          `INSERT INTO custom_entry
            (id, circle_id, item_id, value, unit, taken_at, care_date, recorded_by, recorded_at, via)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'voice')`,
        )
        .bind(id, circle.id, item.id, e.value, v.unit, takenAt, day, me.id, ts);
    }
    const bp = e.kind === 'bp' ? e : null;
    const ml = e.kind === 'urine' ? e.volumeMl : null;
    const problem = bp
      ? Object.values(bpProblems(bp.systolic, bp.diastolic, bp.pulse))[0]
      : urineProblem(ml);
    if (problem) throw bad(problem);
    if (bp) over.push({ id, systolic: bp.systolic, diastolic: bp.diastolic, takenAt });
    return db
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
      );
  });
  try {
    await db.batch([
      db
        .prepare('INSERT INTO speech_save (member_id, request_id, saved_at) VALUES (?, ?, ?)')
        .bind(me.id, requestId, ts),
      ...rows,
    ]);
  } catch (err) {
    // The same Save again (a double tap, or its answer was lost): already saved.
    if (isUniqueViolation(err)) return c.json({ saved: entries.length, again: true });
    throw err;
  }
  for (const m of over) await alertIfOver(c, m, t);
  notify(c, circle.id);
  return c.json({ saved: entries.length }, 201);
});
