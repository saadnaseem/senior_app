// 019: Companion and Get help.
import { Hono } from 'hono';
import { DAY_MAX, type CompanionInfo } from '../../shared/companion';
import type { EmergencyInfo } from '../../shared/emergency';
import { helpBody } from '../../shared/schemas';
import { now, nowIso } from '../lib/clock';
import { latestHelp, raiseHelp, tellTalks } from '../lib/companion/help';
import { AppError, readBody } from '../lib/http';
import { notify, talksFor } from '../lib/hub';
import { requireSession, waitUntil, type AppEnv } from '../lib/session';

export const companion = new Hono<AppEnv>();
companion.use('*', requireSession);

const DAY_MS = 24 * 60 * 60_000;

companion.get('/', async (c) => {
  const circle = c.get('circle');
  const [alarm, row] = await Promise.all([
    latestHelp(c.env.DB, circle.id),
    c.env.DB.prepare(
      'SELECT data FROM emergency_info WHERE circle_id = ? ORDER BY version DESC LIMIT 1',
    )
      .bind(circle.id)
      .first<{ data: string }>(),
  ]);
  const info: CompanionInfo = {
    number: circle.emergency_number,
    contacts: row ? (JSON.parse(row.data) as EmergencyInfo).contacts : [],
    alarm,
  };
  return c.json(info);
});

// FR-1930: Get help never needs the AI. Refused only while Companion is off, where no screen has it.
companion.post('/help', async (c) => {
  const { reason } = await readBody(c, helpBody);
  const circle = c.get('circle');
  if (circle.companion_enabled !== 1) throw new AppError('companion_off');
  const member = c.get('member').id;
  const { id, reached } = await raiseHelp(c.env, circle, member, 'button', reason);
  notify(c, circle.id);
  waitUntil(c, tellTalks(c.env, circle.id, { helped: { member, reached } }));
  return c.json({ id, reached }, 201);
});

// FR-1933: "I'm on it" stops the repeats for everyone. The first one counts.
companion.post('/help/:id/answer', async (c) => {
  const circle = c.get('circle');
  const me = c.get('member');
  const { meta } = await c.env.DB.prepare(
    `UPDATE help_alarm SET answered_by = ?, answered_at = ?
     WHERE id = ? AND circle_id = ? AND answered_at IS NULL`,
  )
    .bind(me.id, nowIso(), c.req.param('id'), circle.id)
    .run();
  if (meta.changes) {
    notify(c, circle.id);
    waitUntil(c, tellTalks(c.env, circle.id, { answered: me.name }));
  }
  return c.json({ alarm: await latestHelp(c.env.DB, circle.id) });
});

companion.get('/talk', async (c) => {
  const circle = c.get('circle');
  if (circle.companion_enabled !== 1 || !c.env.GEMINI_API_KEY) throw new AppError('companion_off');
  if (c.req.header('Upgrade') !== 'websocket') return c.text('Expected WebSocket', 426);
  const used = await c.env.DB.prepare(
    'SELECT COALESCE(SUM(seconds), 0) AS n FROM companion_talk WHERE circle_id = ? AND started_at >= ?',
  )
    .bind(circle.id, new Date(now().getTime() - DAY_MS).toISOString())
    .first<{ n: number }>();
  if (used!.n >= DAY_MAX) throw new AppError('companion_day');
  const headers = new Headers(c.req.raw.headers);
  headers.delete('Cookie');
  headers.set('X-Member', c.get('member').id);
  headers.set('X-Session', c.get('sessionHash'));
  const first = c.req.query('first') === '1' ? '?first=1' : '';
  const res = await talksFor(c.env, circle.id).fetch(`https://hub/talks/new${first}`, { headers });
  if (res.status !== 101) throw new AppError('companion_unavailable');
  return res;
});
