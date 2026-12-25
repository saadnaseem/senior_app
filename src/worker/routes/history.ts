import { Hono } from 'hono';
import {
  ACTIVITY_Q_MAX,
  ACTIVITY_WHAT,
  editableFrom,
  isEditable,
  itemChoices,
  type ActivityBody,
  type ActivityFilter,
  type ActivityWhat,
  type DayBody,
  type HistoryBody,
} from '../../shared/history';
import { addDays, careDate, formatHHMM } from '../../shared/tz';
import { activity, parseActivityCursor } from '../lib/activity';
import { now } from '../lib/clock';
import { checkDay, dayLog, startDate, summaries } from '../lib/history';
import { AppError } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';
import { dosesFor, loadItems } from '../lib/today';
import { dayMeasurements } from './measurements';
import { urineAmountsOf } from '../../shared/measurements';

export const history = new Hono<AppEnv>();
history.use('*', requireSession);

// FR-701, FR-702
history.get('/', async (c) => {
  const circle = c.get('circle');
  const t = now().getTime();
  const today = careDate(t, circle.time_zone);
  const before = c.req.query('before');
  let last = today;
  if (before !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(before) || addDays(before, 0) !== before) {
      throw new AppError('invalid_input', { fields: ['before'] });
    }
    last = addDays(before < today ? before : addDays(today, 1), -1);
  }
  const { days, more } = await summaries(c.env.DB, circle, last, t);
  const body: HistoryBody = {
    days,
    more,
    startDate: startDate(circle),
    editableFrom: editableFrom(today),
  };
  return c.json(body);
});

// FR-711, NFR-703: every day's log, newest first. Registered before /:date.
history.get('/activity', async (c) => {
  const circle = c.get('circle');
  const before = c.req.query('before');
  const cursor = before === undefined ? null : parseActivityCursor(before);
  if (before !== undefined && !cursor) throw new AppError('invalid_input', { fields: ['before'] });
  // FR-722: optional filters; anything not one of the choices is refused, not ignored.
  const what = c.req.query('what');
  const item = c.req.query('item');
  const who = c.req.query('who');
  const q = c.req.query('q');
  const ID = /^[0-9a-f-]{36}$/;
  const bad = [
    what !== undefined && !ACTIVITY_WHAT.includes(what as ActivityWhat) && 'what',
    item !== undefined && !ID.test(item) && 'item',
    who !== undefined && !ID.test(who) && 'who',
    q !== undefined && (!q.trim() || q.length > ACTIVITY_Q_MAX) && 'q',
  ].filter((f): f is string => Boolean(f));
  if (bad.length) throw new AppError('invalid_input', { fields: bad });
  const filter: ActivityFilter = { what: what as ActivityWhat | undefined, item, who, q };
  const [page, items, people, used] = await Promise.all([
    activity(c.env.DB, circle, cursor, undefined, filter),
    loadItems(c.env.DB, circle.id),
    c.env.DB.prepare('SELECT id, name FROM member WHERE circle_id = ? ORDER BY name_key')
      .bind(circle.id)
      .all<{ id: string; name: string }>(),
    // FR-736: stopped items that were ever used. One index look-up per item, not a scan.
    c.env.DB.prepare(
      `SELECT i.id FROM care_item i WHERE i.circle_id = ? AND i.stopped_at IS NOT NULL
         AND (EXISTS (SELECT 1 FROM dose_record r WHERE r.item_id = i.id AND r.undone_at IS NULL)
           OR EXISTS (SELECT 1 FROM custom_entry e WHERE e.item_id = i.id))`,
    )
      .bind(circle.id)
      .all<{ id: string }>(),
  ]);
  const usedIds = new Set(used.results.map((r) => r.id));
  const body: ActivityBody = {
    ...page,
    timeZone: circle.time_zone,
    choices: {
      items: itemChoices(items, formatHHMM, (id) => usedIds.has(id) || id === item), // FR-731, FR-736
      people: people.results,
    },
  };
  return c.json(body);
});

// FR-703, FR-704, FR-705
history.get('/:date', async (c) => {
  const circle = c.get('circle');
  const date = c.req.param('date');
  const t = now().getTime();
  checkDay(date, circle, t);
  const [doses, readings, log] = await Promise.all([
    dosesFor(c.env.DB, circle, date, t),
    dayMeasurements(c.env.DB, circle, date, t),
    dayLog(c.env.DB, circle, date),
  ]);
  const body: DayBody = {
    ...readings,
    date,
    timeZone: circle.time_zone,
    now: new Date(t).toISOString(),
    editable: isEditable(date, careDate(t, circle.time_zone)),
    startDate: startDate(circle),
    doses,
    log,
    urineAmounts: urineAmountsOf(circle.urine_amounts), // 004 FR-352
  };
  return c.json(body);
});
