import { limitsFrom, type AsNeededLimits } from '../../shared/asNeeded';
import { Hono } from 'hono';
import { validateName } from '../../shared/names';
import {
  ITEM_NAME_MAX,
  MAX_ITEMS,
  diffVersions,
  nextHighAlert,
  versionAt,
  normaliseTimes,
  optionalText,
  parseRange,
  rangeJson,
  todayChange,
  type ItemKind,
  type VersionState,
} from '../../shared/schedule';
import { VALUE } from '../../shared/measurements';
import { editItemBody, newItemBody, stopItemBody } from '../../shared/schemas';
import type { Schedule, ScheduleChange, ScheduleItem } from '../../shared/types';
import {
  addDays,
  careDate,
  doseInstant,
  formatHHMM,
  localToUtc,
  utcToLocal,
} from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { KIND_SQL, flagFrom, loadItems } from '../lib/today';
import { CHANGE_AT, CHANGE_COLUMNS, CHANGE_FROM, toChange, type ChangeRow } from '../lib/changes';
import { isUniqueViolation } from '../lib/db';
import { notify } from '../lib/hub';
import { AppError, readBody } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';

export const schedule = new Hono<AppEnv>();
schedule.use('*', requireSession); // FR-116
// Open Today screens refetch after any successful schedule change (003 FR-208).
schedule.use('*', async (c, next) => {
  await next();
  if (c.req.method !== 'GET' && c.res.ok) notify(c, c.get('circle').id);
});

interface Row {
  id: string;
  kind: ItemKind;
  is_exercise: number;
  version: number;
  name: string;
  dose_text: string | null;
  usual_by: string | null;
  times: string;
  effective_from: string;
  unit: string | null;
  value_range: string | null;
  gap_hours: number | null;
  max_per_day: number | null;
  high_alert: number | null;
}

const LATEST = `
  SELECT i.id, ${KIND_SQL} AS kind, i.is_exercise, v.version, v.name, v.dose_text, v.usual_by, v.times, v.effective_from, v.unit, v.value_range, v.gap_hours, v.max_per_day, v.high_alert
  FROM care_item i
  JOIN care_item_version v ON v.item_id = i.id
   AND v.version = (SELECT MAX(version) FROM care_item_version WHERE item_id = i.id)
  WHERE i.circle_id = ? AND i.stopped_at IS NULL`;

const toItem = (r: Row): ScheduleItem => ({
  id: r.id,
  version: r.version,
  kind: r.kind,
  exercise: r.is_exercise === 1,
  name: r.name,
  doseText: r.dose_text,
  usualBy: r.usual_by,
  unit: r.unit,
  range: parseRange(r.value_range),
  asNeeded: limitsFrom(r.kind, JSON.parse(r.times) as string[], r.gap_hours, r.max_per_day),
  highAlert: flagFrom(r.high_alert),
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
    asNeeded?: AsNeededLimits | null;
    highAlert?: boolean | null;
    times: string[];
  },
  kind: ItemKind,
  prev: ScheduleItem | null = null,
): VersionState {
  const v = validateName(body.name, ITEM_NAME_MAX);
  if (!v.ok) throw new AppError('invalid_input', { fields: ['name'] });
  // 012 FR-1101: only custom items may have no times; only they have a unit.
  // 013 FR-1301: a Medicine with no times is as needed, and must say so.
  const asNeeded = kind === 'medicine' && body.times.length === 0 ? (body.asNeeded ?? null) : null;
  if (kind !== 'custom' && body.times.length === 0 && !asNeeded) {
    throw new AppError('invalid_input', { fields: ['times'] });
  }
  return {
    name: v.name,
    doseText: kind === 'custom' ? null : optionalText(body.doseText),
    usualBy: optionalText(body.usualBy),
    times: normaliseTimes(body.times),
    unit: kind === 'custom' ? optionalText(body.unit) : null,
    range: kind === 'custom' && optionalText(body.unit) ? checkRange(body.range ?? null) : null,
    asNeeded: asNeeded && { gapHours: asNeeded.gapHours, maxPerDay: asNeeded.maxPerDay },
    highAlert: nextHighAlert(kind, v.name, body.highAlert, prev),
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
        (item_id, version, name, dose_text, usual_by, times, effective_from, changed_by, change, saved_at, unit, value_range, gap_hours, max_per_day, high_alert)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      s.asNeeded?.gapHours ?? null,
      s.asNeeded?.maxPerDay ?? null,
      s.highAlert == null ? null : Number(s.highAlert),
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
    `SELECT ${CHANGE_COLUMNS} ${CHANGE_FROM}
     WHERE i.circle_id = ?
     ORDER BY ${CHANGE_AT} DESC, v.version DESC
     LIMIT 50`,
  )
    .bind(c.get('circle').id)
    .all<ChangeRow>();
  const body: ScheduleChange[] = results.map(toChange);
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
  // 002 FR-131 (IMP-051): the recipient's own name.
  const full = () =>
    new AppError(
      'schedule_full',
      {},
      `${circle.recipient_name}'s schedule has ${MAX_ITEMS} items, which is the most it can hold.`,
    );
  if ((count?.n ?? 0) >= MAX_ITEMS) throw full();

  const id = crypto.randomUUID();
  const at = nowIso();
  // FR-114 (IMP-250): the count is in the insert, so two adds at once cannot pass the limit. Refused
  // there, the first version has no item to belong to and the whole batch is undone.
  const add = c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO care_item (id, circle_id, kind, is_custom, is_exercise, created_at, created_by)
       SELECT ?, ?, ?, ?, ?, ?, ?
        WHERE (SELECT COUNT(*) FROM care_item WHERE circle_id = ? AND stopped_at IS NULL) < ?`,
    ).bind(
      id,
      circle.id,
      body.kind === 'custom' ? 'medicine' : body.kind, // see migration 0006
      body.kind === 'custom' ? 1 : 0,
      body.kind === 'custom' && body.exercise ? 1 : 0, // 002 FR-136
      at,
      me.id,
      circle.id,
      MAX_ITEMS,
    ),
    // FR-132: "count today" makes the first version start at the beginning of Dad's care day,
    // so today's passed times are on Today (overdue). Otherwise they start tomorrow (FR-109).
    insertVersion(
      c.env.DB,
      id,
      1,
      s,
      body.countToday
        ? new Date(
            localToUtc(careDate(now().getTime(), circle.time_zone), '00:00', circle.time_zone),
          ).toISOString()
        : at,
      me.id,
      'add',
    ),
  ]);
  await add.catch((err: unknown) => {
    throw /FOREIGN KEY constraint failed/i.test(String(err)) ? full() : err;
  });
  return c.json(await current(c.env.DB, circle.id, id), 201);
});

// FR-105, FR-107, FR-109, FR-111
schedule.put('/:id', async (c) => {
  const circle = c.get('circle');
  const body = await readBody(c, editItemBody);
  const item = await current(c.env.DB, circle.id, c.req.param('id'));
  if (body.version !== item.version) throw new AppError('schedule_conflict', { item });
  const s = state(body, item.kind, item);
  // 013 FR-1307: set times and as needed do not switch by an edit.
  if (Boolean(item.asNeeded) !== Boolean(s.asNeeded)) {
    throw new AppError(
      'invalid_input',
      { fields: ['times'] },
      item.asNeeded
        ? 'An as-needed medicine cannot get set times. Stop it and add it again.'
        : 'A medicine with set times cannot become as needed. Stop it and add it again.',
    );
  }
  // FR-110 (IMP-284): a change waiting for tomorrow keeps waiting, with this one in it, unless
  // the person chose to start everything now.
  const waiting = item.startsAt !== null;
  // A page from before `startsNow` sends only `startsTomorrow: false`. It asked "When should this
  // change start?" whenever the times left today differ, so then that false is the choice.
  const startsNow =
    body.startsNow ??
    (body.startsTomorrow === false &&
      !s.asNeeded &&
      todayChange(item.todayTimes, s.times, now().getTime(), circle.time_zone) !== null);
  const unchanged = diffVersions(item, s, item.kind).length === 0;
  if (unchanged && !(waiting && startsNow)) return c.json(item);
  const tomorrow = startsNow ? false : body.startsTomorrow || waiting;
  if (!tomorrow) await refuseIfMarkedDoseDropped(c.env.DB, circle, item, s.times);
  try {
    await insertVersion(
      c.env.DB,
      item.id,
      item.version + 1,
      s,
      !tomorrow
        ? nowIso()
        : (item.startsAt ??
            new Date(
              localToUtc(
                addDays(careDate(now().getTime(), circle.time_zone), 1),
                '00:00',
                circle.time_zone,
              ),
            ).toISOString()),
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
 * dose that was already given. IMP-292: compared by instant, since a dose inside the spring-forward
 * hour (FR-140) reads as a minute before the gap on the clock.
 */
async function refuseIfMarkedDoseDropped(
  db: D1Database,
  circle: { id: string; time_zone: string },
  item: { id: string; todayTimes: string[] },
  newTimes: string[],
) {
  const t = now().getTime();
  const date = careDate(t, circle.time_zone);
  const instant = (hhmm: string) => doseInstant(date, hhmm, circle.time_zone);
  const kept = new Set(newTimes.map(instant));
  const { results } = await db
    .prepare(
      `SELECT scheduled_at FROM dose_record
       WHERE circle_id = ? AND item_id = ? AND care_date = ? AND scheduled_at > ?
         AND undone_at IS NULL ORDER BY scheduled_at`,
    )
    .bind(circle.id, item.id, date, new Date(t).toISOString())
    .all<{ scheduled_at: string }>();
  for (const r of results) {
    const at = Date.parse(r.scheduled_at);
    if (!kept.has(at)) {
      const hhmm =
        item.todayTimes.find((h) => instant(h) === at) ?? utcToLocal(at, circle.time_zone).hhmm;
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
