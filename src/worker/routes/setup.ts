import { Hono } from 'hono';
import { nameKey, normaliseName } from '../../shared/names';
import { setupBody } from '../../shared/schemas';
import { nowIso } from '../lib/clock';
import { hashPin, newSalt, randomToken, timingSafeEqual } from '../lib/crypto';
import { googleOn } from '../lib/google';
import { getCircle, isUniqueViolation } from '../lib/db';
import { reserveAttempt, rightPin, setupCounters, wrongPin } from '../lib/lockout';
import { AppError, inviteUrl, readBody } from '../lib/http';
import { startSession, type AppEnv } from '../lib/session';

export const setup = new Hono<AppEnv>();

// FR-001: the app asks whether to show the setup screen.
// 018 FR-1820: and whether the signed-out screens offer Google.
setup.get('/status', async (c) =>
  c.json({
    setupNeeded: !(await getCircle(c.env.DB)),
    ...(googleOn(c.env) ? { google: true as const } : {}),
  }),
);

// FR-002, FR-003, CON-002
setup.post('/', async (c) => {
  if (await getCircle(c.env.DB)) throw new AppError('setup_done');
  const body = await readBody(c, setupBody);
  // 001 FR-029 (review note): wrong setup codes are limited like PINs, 5 per network and 20 in all
  // per 15 minutes, counted before the code is checked.
  const counters = setupCounters(c.req.header('CF-Connecting-IP') ?? 'unknown');
  const r = await reserveAttempt(c.env.DB, counters);
  if (r.locked) throw new AppError('pin_locked', { retryAt: r.until.toISOString() });
  const expected = c.env.SETUP_CODE ?? '';
  if (!expected || !timingSafeEqual(body.setupCode, expected)) {
    const w = await wrongPin(c.env.DB, counters, r.counts);
    if (w.lockedUntil) throw new AppError('pin_locked', { retryAt: w.lockedUntil.toISOString() });
    throw new AppError('setup_code_wrong');
  }
  await rightPin(c.env.DB, counters);

  const circleId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const salt = newSalt();
  const token = randomToken(24);
  const ts = nowIso();
  const adminName = normaliseName(body.adminName);
  // FR-002 (IMP-352): the circle, its first admin and that admin's session are one write, so a
  // failure never leaves a chart that nobody is signed in to.
  try {
    await startSession(c, memberId, 'pin', [
      c.env.DB.prepare(
        `INSERT INTO circle (id, recipient_name, time_zone, pin_hash, pin_salt, invite_token, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        circleId,
        normaliseName(body.recipientName),
        body.timeZone,
        await hashPin(body.pin, salt),
        salt,
        token,
        ts,
      ),
      c.env.DB.prepare(
        `INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      ).bind(memberId, circleId, adminName, nameKey(adminName), ts),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new AppError('setup_done');
    throw err;
  }
  return c.json({ inviteUrl: inviteUrl(c, token) }, 201);
});
