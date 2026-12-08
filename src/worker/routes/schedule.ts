import { Hono } from 'hono';
import { validateName } from '../../shared/names';
import {
  ITEM_NAME_MAX,
  MAX_ITEMS,
  diffVersions,
  versionAt,
  normaliseTimes,
  optionalText,
  parseRange,
  rangeJson,
  type ItemKind,
  type VersionState,
} from '../../shared/schedule';
import { VALUE } from '../../shared/measurements';
import { editItemBody, newItemBody, stopItemBody } from '../../shared/schemas';
import type { Schedule, ScheduleChange, ScheduleItem } from '../../shared/types';
import { addDays, careDate, formatHHMM, localToUtc, utcToLocal } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { KIND_SQL, loadItems } from '../lib/today';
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
  unit: string | null;
  value_range: string | null;
}

const LATEST = `
  SELECT i.id, ${KIND_SQL} AS kind, v.version, v.name, v.dose_text, v.usual_by, v.times, v.effective_from, v.unit, v.value_range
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
  unit: r.unit,
  range: parseRange(r.value_range),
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

function state(
  body: {
    name: string;
    doseText?: string | null;
    usualBy?: string | null;
    unit?: string | null;
    range?: [number | null, number | null] | null;
    times: string[];
  },
  kind: ItemKind,
): VersionState {
  const v = validateName(body.name, ITEM_NAME_MAX);
  if (!v.ok) throw new AppError('invalid_input', { fields: ['name'] });
  // 012 FR-1101: only custom items may have no times; only they have a unit.
  if (kind !== 'custom' && body.times.length === 0) {
    throw new AppError('invalid_input', { fields: ['times'] });
  }
  return {
    name: v.name,
    doseText: kind === 'custom' ? null : optionalText(body.doseText),
    usualBy: optionalText(body.usualBy),
    times: normaliseTimes(body.times),
    unit: kind === 'custom' ? optionalText(body.unit) : null,
    range: kind === 'custom' && optionalText(body.unit) ? checkRange(body.range ?? null) : null,
  };
}

/** 012 FR-1112: limits must be inside the general limits, lowest below highest. */
function checkRange(r: [number | null, number | null] | null) {
  if (!r || (r[0] === null && r[1] === null)) return null;
  const [lo, hi] = r;
  const bad = (v: number | null) => v !== null && (v < VALUE.min || v > VALUE.max);
  if (bad(lo) || bad(hi) || (lo !== null && hi !== null && lo >= hi)) {
    throw new AppError(
      'invalid_input',
      { fields: ['range'] },
      'The lowest number must be below the highest.',
    );
  }
  return r;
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
        (item_id, version, name, dose_text, usual_by, times, effective_from, changed_by, change, saved_at, unit, value_range)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      s.unit,
      rangeJson(s.range),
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
    `SELECT COALESCE(v.saved_at, v.effective_from) AS effective_from, v.change, v.name, v.dose_text, v.usual_by, v.times, v.unit, v.value_range, ${KIND_SQL} AS kind,
            m.name AS member_name,
            p.name AS p_name, p.dose_text AS p_dose_text, p.usual_by AS p_usual_by, p.times AS p_times, p.unit AS p_unit, p.value_range AS p_range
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
      unit: string | null;
      value_range: string | null;
      kind: ItemKind;
      member_name: string;
      p_name: string | null;
      p_dose_text: string | null;
      p_usual_by: string | null;
      p_times: string | null;
      p_unit: string | null;
      p_range: string | null;
    }>();
  const body: ScheduleChange[] = results.map((r) => {
    const next = {
      name: r.name,
      doseText: r.dose_text,
      usualBy: r.usual_by,
      times: JSON.parse(r.times) as string[],
      unit: r.unit,
      range: parseRange(r.value_range),
    };
    const prev =
      r.p_name === null
        ? null
        : {
            name: r.p_name,
            doseText: r.p_dose_text,
            usualBy: r.p_usual_by,
            times: JSON.parse(r.p_times ?? '[]') as string[],
            unit: r.p_unit,
            range: parseRange(r.p_range),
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
  const s = state(body, body.kind);
  const count = await c.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM care_item WHERE circle_id = ? AND stopped_at IS NULL',
  )
    .bind(circle.id)
    .first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_ITEMS) {
    // 002 FR-131 (IMP-051): the recipient's own name.
    throw new AppError(
      'schedule_full',
      {},
      `${circle.recipient_name}'s schedule has ${MAX_ITEMS} items, which is the most it can hold.`,
    );
  }

  const id = crypto.randomUUID();
  const at = nowIso();
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO care_item (id, circle_id, kind, is_custom, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(
      id,
      circle.id,
      body.kind === 'custom' ? 'medicine' : body.kind, // see migration 0006
      body.kind === 'custom' ? 1 : 0,
      at,
      me.id,
    ),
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
  const s = state(body, item.kind);
  if (diffVersions(item, s).length === 0) return c.json(item);
  if (!body.startsTomorrow) await refuseIfMarkedDoseDropped(c.env.DB, circle, item.id, s.times);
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

/**
 * FR-117: a "Start now" edit may not take away a dose of this item that is already marked
 * (given or skipped early) and still ahead of now, or its new time would start alerting for a
 * dose that was already given.
 */
async function refuseIfMarkedDoseDropped(
  db: D1Database,
  circle: { id: string; time_zone: string },
  itemId: string,
  newTimes: string[],
) {
  const t = now().getTime();
  const { results } = await db
    .prepare(
      `SELECT scheduled_at FROM dose_record
       WHERE circle_id = ? AND item_id = ? AND care_date = ? AND scheduled_at > ?
         AND undone_at IS NULL ORDER BY scheduled_at`,
    )
    .bind(circle.id, itemId, careDate(t, circle.time_zone), new Date(t).toISOString())
    .all<{ scheduled_at: string }>();
  for (const r of results) {
    const hhmm = utcToLocal(r.scheduled_at, circle.time_zone).hhmm;
    if (!newTimes.includes(hhmm)) {
      throw new AppError(
        'dose_marked_today',
        {},
        `Today's ${formatHHMM(hhmm)} dose is already marked. Choose Start tomorrow, or undo it first.`,
      );
    }
  }
}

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
