import { Hono } from 'hono';
import { timingsBody } from '../../shared/timings';
import { readBody } from '../lib/http';
import { requireSession, type AppEnv } from '../lib/session';

/**
 * 003 NFR-213 (IMP-100): app-start and screen-move times from signed-in phones, written to the
 * Worker's log for later checks. Only the timing name, the milliseconds and Cloudflare's
 * location code: no member, circle, session or address.
 */
export const timings = new Hono<AppEnv>();

timings.post('/', requireSession, async (c) => {
  const body = await readBody(c, timingsBody);
  const colo = (c.req.raw as { cf?: { colo?: string } }).cf?.colo ?? null;
  for (const t of body.timings) {
    console.log(JSON.stringify({ event: 'timing', name: t.name, ms: t.ms, colo }));
  }
  return c.body(null, 204);
});
