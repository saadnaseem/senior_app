import { Hono } from 'hono';
import { nameKey, normaliseName } from '../../shared/names';
import { setupBody } from '../../shared/schemas';
import { nowIso } from '../lib/clock';
import { hashPin, newSalt, randomToken, timingSafeEqual } from '../lib/crypto';
import { getCircle, isUniqueViolation } from '../lib/db';
import { AppError, inviteUrl, readBody } from '../lib/http';
import { startSession, type AppEnv } from '../lib/session';

export const setup = new Hono<AppEnv>();

// FR-001: the app asks whether to show the setup screen.
setup.get('/status', async (c) => c.json({ setupNeeded: !(await getCircle(c.env.DB)) }));

// FR-002, FR-003, CON-002
setup.post('/', async (c) => {
  if (await getCircle(c.env.DB)) throw new AppError('setup_done');
  const body = await readBody(c, setupBody);
  const expected = c.env.SETUP_CODE ?? '';
  if (!expected || !timingSafeEqual(body.setupCode, expected)) {
    throw new AppError('setup_code_wrong');
  }

  const circleId = crypto.randomUUID();
  const memberId = crypto.randomUUID();
  const salt = newSalt();
  const token = randomToken(24);
  const ts = nowIso();
  const adminName = normaliseName(body.adminName);
  try {
    await c.env.DB.batch([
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
  await startSession(c, memberId);
  return c.json({ inviteUrl: inviteUrl(c, token) }, 201);
});
