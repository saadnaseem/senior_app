import { Hono } from 'hono';
import { rangeProblem } from '../../shared/report';
import { careDate } from '../../shared/tz';
import { now } from '../lib/clock';
import { startDate } from '../lib/history';
import { AppError } from '../lib/http';
import { buildReport } from '../lib/report';
import { requireSession, type AppEnv } from '../lib/session';

export const report = new Hono<AppEnv>();
report.use('*', requireSession);

// FR-901 – FR-906, FR-908
report.get('/', async (c) => {
  const circle = c.get('circle');
  const t = now().getTime();
  const from = c.req.query('from') ?? '';
  const to = c.req.query('to') ?? '';
  const problem = rangeProblem(from, to, startDate(circle), careDate(t, circle.time_zone));
  if (problem === 'invalid_input') throw new AppError('invalid_input', { fields: ['from', 'to'] });
  if (problem) throw new AppError(problem);
  return c.json(await buildReport(c.env.DB, circle, from, to, t, c.get('member').name));
});
