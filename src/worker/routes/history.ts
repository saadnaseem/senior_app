import { Hono } from 'hono';
import {
  editableFrom,
  isEditable,
  type ActivityBody,
  type DayBody,
  type HistoryBody,
} from '../../shared/history';
import { addDays, careDate } from '../../shared/tz';
import { activity, parseActivityCursor } from '../lib/activity';
import { now } from '../lib/clock';
import { checkDay, dayLog, startDate, summaries } from '../lib/history';
import { AppError } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';
import { dosesFor } from '../lib/today';
import { dayMeasurements } from './measurements';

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
  const page = await activity(c.env.DB, circle, cursor);
  const body: ActivityBody = { ...page, timeZone: circle.time_zone };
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
  };
  return c.json(body);
});
