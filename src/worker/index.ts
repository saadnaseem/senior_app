import { Hono } from 'hono';
import { nowIso } from './lib/clock';
import { AppError, errorResponse } from './lib/http';
import type { AppEnv } from './lib/session';
import { circle } from './routes/circle';
import { invite } from './routes/invite';
import { me } from './routes/me';
import { alerts } from './routes/alerts';
import { history } from './routes/history';
import { measurements } from './routes/measurements';
import { sweep } from './lib/alerts';
import { sendSummary } from './lib/summary';
import type { Env } from './env';
import { members } from './routes/members';
import { exportData } from './routes/export';
import { report } from './routes/report';
import { schedule } from './routes/schedule';
import { setup } from './routes/setup';
import { today } from './routes/today';
import { trends } from './routes/trends';
import { timings } from './routes/timings';
import { hubFor } from './lib/hub';
import { requireSession } from './lib/session';
import { connect } from './routes/connect';
import { mcpHandler } from './mcp/server';
import { OAuthProvider } from '@cloudflare/workers-oauth-provider';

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
  if ((write || c.req.path === '/api/live') && origin && origin !== new URL(c.req.url).origin)
    throw new AppError('wrong_origin');
  if (write) {
    const type = c.req.header('Content-Type') ?? '';
    if (!type.startsWith('application/json')) throw new AppError('unsupported');
  }
  await next();
});

// 014 FR-1403: the page an AI assistant sends the member to.
app.route('/', connect);

app.get('/api/health', (c) => c.json({ ok: true, time: nowIso() }));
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
app.route('/api/timings', timings);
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

const DAY_S = 86_400;

/** 014 (D-034): one provider per address the app is served at (the resource URL must match). */
const providers = new Map<string, OAuthProvider<Env>>();
function providerFor(origin: string): OAuthProvider<Env> {
  let p = providers.get(origin);
  if (!p) {
    p = new OAuthProvider<Env>({
      apiRoute: '/mcp',
      apiHandler: mcpHandler,
      defaultHandler: { fetch: app.fetch as ExportedHandlerFetchHandler<Env> },
      authorizeEndpoint: '/oauth/authorize',
      tokenEndpoint: '/oauth/token',
      clientRegistrationEndpoint: '/oauth/register',
      scopesSupported: ['log'],
      accessTokenTTL: 3600, // FR-1404
      refreshTokenIdleTTL: 90 * DAY_S, // FR-1404: 90 days from last use
      resourceMetadata: {
        resource: `${origin}/mcp`,
        authorization_servers: [origin],
        bearer_methods_supported: ['header'],
        resource_name: "Dad's care chart",
      },
    });
    providers.set(origin, p);
  }
  return p;
}

export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    // Without the KV namespace (Dad's app until 014 ships) nothing changes: no /mcp, no OAuth.
    if (!env.OAUTH_KV) return app.fetch(request, env, ctx);
    return providerFor(new URL(request.url).origin).fetch(request, env, ctx);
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
  },
} satisfies ExportedHandler<Env>;
