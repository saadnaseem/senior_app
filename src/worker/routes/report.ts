import { Hono } from 'hono';
import { rangeProblem, type ReportBody } from '../../shared/report';
import { careDate } from '../../shared/tz';
import { now } from '../lib/clock';
import { startDate } from '../lib/history';
import { AppError } from '../lib/http';
import { buildMedicineList, buildReport } from '../lib/report';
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
  const body = await buildReport(c.env.DB, circle, from, to, t, c.get('member').name);
  await addItemDates(c.env.DB, body, circle.time_zone);
  return c.json(body);
});

// FR-938, FR-939 (IMP-303): the printed medicine list. Read only.
report.get('/medicines', async (c) =>
  c.json(await buildMedicineList(c.env.DB, c.get('circle'), now().getTime(), c.get('member').name)),
);

/**
 * FR-934: when two Doses-by-item rows share a name, add each one's first care date and, when its
 * latest version is a stop, the stop date, so the screen can tell them apart. One extra query, and
 * only then (NFR-901 holds for the usual report).
 */
export async function addItemDates(db: D1Database, body: ReportBody, zone: string): Promise<void> {
  const names = new Map<string, number>();
  for (const i of body.items) {
    const k = i.name.trim().toLocaleLowerCase();
    names.set(k, (names.get(k) ?? 0) + 1);
  }
  const ids = body.items
    .filter((i) => (names.get(i.name.trim().toLocaleLowerCase()) ?? 0) > 1)
    .map((i) => i.itemId);
  if (!ids.length) return;
  const { results } = await db
    .prepare(
      `SELECT item_id, effective_from, change FROM care_item_version
       WHERE item_id IN (SELECT value FROM json_each(?)) ORDER BY item_id, version`,
    )
    .bind(JSON.stringify(ids)) // one bound value however many items (D1 allows 100)
    .all<{ item_id: string; effective_from: string; change: string }>();
  const dates = new Map<string, { addedOn: string; stoppedOn: string | null }>();
  for (const r of results) {
    const day = careDate(Date.parse(r.effective_from), zone);
    const d = dates.get(r.item_id) ?? { addedOn: day, stoppedOn: null };
    d.stoppedOn = r.change === 'stop' ? day : null; // latest version wins
    dates.set(r.item_id, d);
  }
  for (const i of body.items) {
    const d = dates.get(i.itemId);
    if (d) Object.assign(i, d);
  }
}
