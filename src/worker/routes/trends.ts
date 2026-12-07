import { Hono } from 'hono';
import { RANGES, type TrendsBody } from '../../shared/trends';
import { addDays, careDate } from '../../shared/tz';
import { now } from '../lib/clock';
import { customSeries, startDate, summaries } from '../lib/history';
import { AppError } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';

export const trends = new Hono<AppEnv>();
trends.use('*', requireSession);

// FR-801 – FR-804
trends.get('/', async (c) => {
  const circle = c.get('circle');
  const days = Number(c.req.query('days') ?? 30);
  if (!(RANGES as readonly number[]).includes(days)) {
    throw new AppError('invalid_input', { fields: ['days'] });
  }
  const t = now().getTime();
  const to = careDate(t, circle.time_zone);
  const start = startDate(circle);
  const from = addDays(to, -(days - 1)) < start ? start : addDays(to, -(days - 1));
  const [summary, bp, custom] = await Promise.all([
    summaries(c.env.DB, circle, to, t, days),
    c.env.DB.prepare(
      `SELECT taken_at, systolic, diastolic, pulse FROM measurement
       WHERE circle_id = ? AND kind = 'bp' AND care_date BETWEEN ? AND ? AND removed_at IS NULL
       ORDER BY taken_at, rowid`,
    )
      .bind(circle.id, from, to)
      .all<{ taken_at: string; systolic: number; diastolic: number; pulse: number | null }>(),
    customSeries(c.env.DB, circle.id, from, to),
  ]);
  const body: TrendsBody = {
    from,
    to,
    days: summary.days.reverse(),
    bp: bp.results.map((r) => ({
      takenAt: r.taken_at,
      systolic: r.systolic,
      diastolic: r.diastolic,
      pulse: r.pulse,
    })),
    custom,
  };
  return c.json(body);
});
