import { Hono } from 'hono';
import { nowIso } from './lib/clock';
import { AppError, errorResponse } from './lib/http';
import type { AppEnv } from './lib/session';
import { circle } from './routes/circle';
import { invite } from './routes/invite';
import { me } from './routes/me';
import { members } from './routes/members';
import { schedule } from './routes/schedule';
import { setup } from './routes/setup';

export const app = new Hono<AppEnv>();

// CON-003: nothing under /api is indexable or cacheable.
app.use('/api/*', async (c, next) => {
  await next();
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'no-referrer');
});

// Writes must be JSON: with SameSite=Lax cookies this blocks cross-site form posts.
app.use('/api/*', async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') {
    const type = c.req.header('Content-Type') ?? '';
    if (!type.startsWith('application/json')) throw new AppError('unsupported');
  }
  await next();
});

app.get('/api/health', (c) => c.json({ ok: true, time: nowIso() }));
app.route('/api/setup', setup);
app.route('/api/invite', invite);
app.route('/api', me);
app.route('/api/members', members);
app.route('/api/circle', circle);
app.route('/api/schedule', schedule);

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

export default app;
