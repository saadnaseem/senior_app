import { Hono } from 'hono';
import { validateName } from '../../shared/names';
import {
  ITEM_NAME_MAX,
  MAX_ITEMS,
  diffVersions,
  versionAt,
  normaliseTimes,
  optionalText,
  type ItemKind,
  type VersionState,
} from '../../shared/schedule';
import { editItemBody, newItemBody, stopItemBody } from '../../shared/schemas';
import type { Schedule, ScheduleChange, ScheduleItem } from '../../shared/types';
import { addDays, careDate, localToUtc } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { loadItems } from '../lib/today';
import { isUniqueViolation } from '../lib/db';
import { notify } from '../lib/hub';
import { AppError, readBody } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';

export const schedule = new Hono<AppEnv>();
schedule.use('*', requireSession); // FR-116
// Open Today screens refetch after any successful schedule change (003 FR-208).
schedule.use('*', async (c, next) => {
  await next();
  if (c.req.method !== 'GET' && c.res.ok) await notify(c.env, c.get('circle').id);
});

interface Row {
  id: string;
  kind: ItemKind;
  version: number;
  name: string;
  dose_text: string | null;
  usual_by: string | null;
  times: string;
  effective_from: string;
}

const LATEST = `
  SELECT i.id, i.kind, v.version, v.name, v.dose_text, v.usual_by, v.times, v.effective_from
  FROM care_item i
  JOIN care_item_version v ON v.item_id = i.id
   AND v.version = (SELECT MAX(version) FROM care_item_version WHERE item_id = i.id)
  WHERE i.circle_id = ? AND i.stopped_at IS NULL`;

const toItem = (r: Row): ScheduleItem => ({
  id: r.id,
  version: r.version,
  kind: r.kind,
  name: r.name,
  doseText: r.dose_text,
  usualBy: r.usual_by,
  times: JSON.parse(r.times) as string[],
  startsAt: r.effective_from,
  todayTimes: JSON.parse(r.times) as string[],
});

/** FR-110: what is in force right now, when the latest change starts later (tomorrow). */
async function withToday(db: D1Database, circleId: string, items: ScheduleItem[]) {
  const t = now().getTime();
  if (!items.some((i) => Date.parse(i.startsAt!) > t)) {
    return items.map((i) => ({ ...i, startsAt: null }));
  }
  const history = new Map((await loadItems(db, circleId)).map((h) => [h.id, h.versions]));
  return items.map((i) => {
    if (Date.parse(i.startsAt!) <= t) return { ...i, startsAt: null };
    const inForce = versionAt(history.get(i.id) ?? [], t);
    return { ...i, todayTimes: inForce ? inForce.times : [] };
  });
}

function state(body: {
  name: string;
  doseText?: string | null;
  usualBy?: string | null;
  times: string[];
}): VersionState {
  const v = validateName(body.name, ITEM_NAME_MAX);
  if (!v.ok) throw new AppError('invalid_input', { fields: ['name'] });
  return {
    name: v.name,
    doseText: optionalText(body.doseText),
    usualBy: optionalText(body.usualBy),
    times: normaliseTimes(body.times),
  };
}

async function current(db: D1Database, circleId: string, id: string) {
  const row = await db.prepare(`${LATEST} AND i.id = ?`).bind(circleId, id).first<Row>();
  if (!row) throw new AppError('item_not_found');
  return (await withToday(db, circleId, [toItem(row)]))[0]!;
}

const insertVersion = (
  db: D1Database,
  itemId: string,
  version: number,
  s: VersionState,
  at: string,
  by: string,
  change: 'add' | 'edit' | 'stop',
) =>
  db
    .prepare(
      `INSERT INTO care_item_version
        (item_id, version, name, dose_text, usual_by, times, effective_from, changed_by, change, saved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      itemId,
      version,
      s.name,
      s.doseText,
      s.usualBy,
      JSON.stringify(s.times),
      at,
      by,
      change,
      nowIso(),
    );

// FR-101
schedule.get('/', async (c) => {
  const circle = c.get('circle');
  const { results } = await c.env.DB.prepare(`${LATEST} ORDER BY i.created_at, i.rowid`)
    .bind(circle.id)
    .all<Row>();
  const body: Schedule = {
    timeZone: circle.time_zone,
    items: await withToday(c.env.DB, circle.id, results.map(toItem)),
  };
  return c.json(body);
});

// FR-108
schedule.get('/changes', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT COALESCE(v.saved_at, v.effective_from) AS effective_from, v.change, v.name, v.dose_text, v.usual_by, v.times, i.kind,
            m.name AS member_name,
            p.name AS p_name, p.dose_text AS p_dose_text, p.usual_by AS p_usual_by, p.times AS p_times
     FROM care_item_version v
     JOIN care_item i ON i.id = v.item_id
     JOIN member m ON m.id = v.changed_by
     LEFT JOIN care_item_version p ON p.item_id = v.item_id AND p.version = v.version - 1
     WHERE i.circle_id = ?
     ORDER BY COALESCE(v.saved_at, v.effective_from) DESC, v.version DESC
     LIMIT 50`,
  )
    .bind(c.get('circle').id)
    .all<{
      effective_from: string;
      change: 'add' | 'edit' | 'stop';
      name: string;
      dose_text: string | null;
      usual_by: string | null;
      times: string;
      kind: ItemKind;
      member_name: string;
      p_name: string | null;
      p_dose_text: string | null;
      p_usual_by: string | null;
      p_times: string | null;
    }>();
  const body: ScheduleChange[] = results.map((r) => {
    const next = {
      name: r.name,
      doseText: r.dose_text,
      usualBy: r.usual_by,
      times: JSON.parse(r.times) as string[],
    };
    const prev =
      r.p_name === null
        ? null
        : {
            name: r.p_name,
            doseText: r.p_dose_text,
            usualBy: r.p_usual_by,
            times: JSON.parse(r.p_times ?? '[]') as string[],
          };
    return {
      at: r.effective_from,
      memberName: r.member_name,
      itemName: r.name,
      kind: r.kind,
      change: r.change,
      fields: r.change === 'stop' ? [] : diffVersions(prev, next),
    };
  });
  return c.json(body);
});

// FR-102, FR-103, FR-107, FR-114
schedule.post('/', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const body = await readBody(c, newItemBody);
  const s = state(body);
  const count = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM care_item WHERE circle_id = ? AND stopped_at IS NULL',
  )
    .bind(circle.id)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_ITEMS) throw new AppError('schedule_full');

  const id = crypto.randomUUID();
  const at = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO care_item (id, circle_id, kind, created_at, created_by) VALUES (?, ?, ?, ?, ?)',
    ).bind(id, circle.id, body.kind, at, me.id),
    insertVersion(c.env.DB, id, 1, s, at, me.id, 'add'),
  ]);
  return c.json(await current(c.env.DB, circle.id, id), 201);
});

// FR-105, FR-107, FR-109, FR-111
schedule.put('/:id', async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, editItemBody);
  const item = await current(c.env.DB, circle.id, c.req.param('id'));
  if (body.version !== item.version) throw new AppError('schedule_conflict', { item });
  const s = state(body);
  if (diffVersions(item, s).length === 0) return c.json(item);
  try {
    await insertVersion(
      c.env.DB,
      item.id,
      item.version + 1,
      s,
      body.startsTomorrow
        ? new Date(
            localToUtc(
              addDays(careDate(now().getTime(), circle.time_zone), 1),
              '00:00',
              circle.time_zone,
            ),
          ).toISOString()
        : nowIso(),
      c.get('member').id,
      'edit',
    ).run();
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError('schedule_conflict', {
        item: await current(c.env.DB, circle.id, item.id),
      });
    }
    throw err;
  }
  return c.json(await current(c.env.DB, circle.id, item.id));
});

// FR-106, FR-107
schedule.delete('/:id', async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, stopItemBody);
  const item = await current(c.env.DB, circle.id, c.req.param('id'));
  if (body.version !== item.version) throw new AppError('schedule_conflict', { item });
  const at = nowIso();
  const stop: VersionState = { ...item, times: [] };
  try {
    await c.env.DB.batch([
      insertVersion(c.env.DB, item.id, item.version + 1, stop, at, c.get('member').id, 'stop'),
      c.env.DB.prepare('UPDATE care_item SET stopped_at = ? WHERE id = ?').bind(at, item.id),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('schedule_conflict', { item });
    throw err;
  }
  return c.json({ ok: true });
});
