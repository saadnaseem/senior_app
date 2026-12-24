import { Hono } from 'hono';
import { SWEEP_STALE_MS, sweepAgeMin, sweepAgeMs } from '../shared/alerts';
import { now, nowIso } from './lib/clock';
import { getCircle } from './lib/db';
import { AppError, errorResponse } from './lib/http';
import type { AppEnv } from './lib/session';
import { circle } from './routes/circle';
import { invite } from './routes/invite';
import { me } from './routes/me';
import { alerts } from './routes/alerts';
import { history } from './routes/history';
import { measurements } from './routes/measurements';
import { isPruneTime, pruneAlerts, sweep } from './lib/alerts';
import { sendSummary } from './lib/summary';
import type { Env } from './env';
import { members } from './routes/members';
import { e2eClock } from './routes/e2eClock';
import { exportData } from './routes/export';
import { emergency } from './routes/emergency';
import { report } from './routes/report';
import { schedule } from './routes/schedule';
import { setup } from './routes/setup';
import { today } from './routes/today';
import { speech } from './routes/speech';
import { companion } from './routes/companion';
import { trends } from './routes/trends';
import { timings } from './routes/timings';
import { hubFor } from './lib/hub';
import { requireSession } from './lib/session';
import { connect } from './routes/connect';
import { google, googleApi } from './routes/google';
import { agents } from './routes/agents';
import { agentFetch, isAgentPath } from './mcp/oauth';

export { CircleHub } from './lib/hub';

export const app = new Hono<AppEnv>();

// CON-003: nothing under /api is indexable or cacheable.
app.use('/api/*', async (c, next) => {
  await next();
  if (c.res.status === 101) return; // WebSocket upgrade: headers are fixed
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
});

// Writes must be JSON: with SameSite=Lax cookies this blocks cross-site form posts.
// 001 FR-066 (IMP-138): a write, or the live socket, that names another site as its Origin is
// refused. A request with no Origin (curl, older tools) is left to the JSON and cookie rules.
app.use('/api/*', async (c, next) => {
  const write = c.req.method !== 'GET' && c.req.method !== 'HEAD';
  const origin = c.req.header('Origin');
  if (
    (write || c.req.path === '/api/live' || c.req.path === '/api/companion/talk') &&
    origin &&
    origin !== new URL(c.req.url).origin
  )
    throw new AppError('wrong_origin');
  if (write) {
    const type = c.req.header('Content-Type') ?? '';
    if (!type.startsWith('application/json')) throw new AppError('unsupported');
  }
  await next();
});

// 014 FR-1403: the page an AI assistant sends the member to.
app.route('/', connect);
// 018 (D-037): Google sign-in. 404 without its two secrets.
app.route('/', google);

// 005 NFR-403 (IMP-239): for an uptime monitor. 503 when the database does not answer or no sweep
// has finished for 5 minutes. A chart no sweep has ever run for is new (or local): not an outage.
app.get('/api/health', async (c) => {
  const t = now().getTime();
  try {
    const last = (await getCircle(c.env.DB))?.last_sweep_at ?? null;
    const ok = (sweepAgeMs(last, t) ?? 0) <= SWEEP_STALE_MS;
    return c.json({ ok, time: nowIso(), sweepAgeMin: sweepAgeMin(last, t) }, ok ? 200 : 503);
  } catch (err) {
    console.error(JSON.stringify({ event: 'health_failed', message: (err as Error).message }));
    return c.json({ ok: false, time: nowIso(), sweepAgeMin: null }, 503);
  }
});
app.route('/api/setup', setup);
app.route('/api/invite', invite);
app.route('/api', me);
app.route('/api/members', members);
app.route('/api/circle', circle);
app.route('/api/schedule', schedule);
app.route('/api/measurements', measurements);
app.route('/api/alerts', alerts);
app.route('/api/history', history);
app.route('/api/trends', trends);
app.route('/api/report', report);
app.route('/api/export', exportData);
app.route('/api/emergency', emergency);
app.route('/api/timings', timings);
app.route('/api/agents', agents);
app.route('/api/google', googleApi);
app.route('/api/e2e/clock', e2eClock); // 404 everywhere but the local e2e clock server
app.route('/api/speech', speech);
app.route('/api/companion', companion); // 019
app.route('/api', today);

// FR-208: live updates. The session is checked here; the hub only holds sockets.
app.get('/api/live', requireSession, (c) => {
  if (c.req.header('Upgrade') !== 'websocket') return c.text('Expected WebSocket', 426);
  return hubFor(c.env, c.get('circle').id).fetch(c.req.raw);
});

app.notFound((c) =>
  c.req.path.startsWith('/api/')
    ? c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404)
    : c.env.ASSETS.fetch(c.req.raw),
);

app.onError((err, c) => {
  if (err instanceof AppError) return errorResponse(c, err);
  // Never log request bodies: they can hold PINs (NFR-003).
  console.error(
    JSON.stringify({ event: 'unhandled_error', path: c.req.path, message: err.message }),
  );
  return errorResponse(c, new AppError('server_error'));
});

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    // 014 FR-1435: only the assistants' own addresses go through the OAuth library.
    return isAgentPath(new URL(request.url).pathname)
      ? agentFetch(request, env, ctx, app.fetch)
      : app.fetch(request, env, ctx);
  },
  // 005: the reminder / escalation sweep, every minute.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      sweep(env).catch((err: Error) =>
        console.error(JSON.stringify({ event: 'sweep_failed', message: err.message })),
      ),
    );
    // 006 FR-506 (D-030): the evening summary, on its own so a failure never stops the sweep.
    ctx.waitUntil(
      sendSummary(env).catch((err: Error) =>
        console.error(JSON.stringify({ event: 'summary_failed', message: err.message })),
      ),
    );
    if (isPruneTime(now()))
      ctx.waitUntil(
        pruneAlerts(env).catch((err: Error) =>
          console.error(JSON.stringify({ event: 'prune_failed', message: err.message })),
        ),
      );
  },
} satisfies ExportedHandler<Env>;
