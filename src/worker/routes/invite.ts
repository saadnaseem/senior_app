import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { nameKey, normaliseName, validateName } from '../../shared/names';
import { inviteLookupBody, joinBody, pinBody } from '../../shared/schemas';
import type { PinOk } from '../../shared/types';
import { now, nowIso } from '../lib/clock';
import { randomToken, signTicket, verifyPin, verifyTicket } from '../lib/crypto';
import {
  activeMember,
  activeMembers,
  getCircleByInvite,
  isUniqueViolation,
  MAX_MEMBERS,
} from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { countersFor, reserveAttempt, rightPin, wrongPin } from '../lib/lockout';
import { currentSessionHash, endSession, startSession, type AppEnv } from '../lib/session';

export const invite = new Hono<AppEnv>();

const DEVICE_COOKIE = 'cc_device';
const TICKET_MS = 10 * 60_000;

async function circleFor(c: Context<AppEnv>, token: string) {
  const circle = token.length >= 16 ? await getCircleByInvite(c.env.DB, token) : null;
  if (!circle) throw new AppError('invite_invalid'); // FR-023
  return circle;
}

function deviceId(c: Context<AppEnv>): string {
  let id = getCookie(c, DEVICE_COOKIE);
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    id = randomToken(16);
    setCookie(c, DEVICE_COOKIE, id, {
      path: '/api/invite',
      httpOnly: true,
      sameSite: 'Lax',
      secure: new URL(c.req.url).protocol === 'https:',
      maxAge: 365 * 86_400,
    });
  }
  return id;
}

// FR-005: only the recipient's name before the PIN. FR-041: the token is in the body.
invite.post('/lookup', async (c) => {
  const { token } = await readBody(c, inviteLookupBody);
  const circle = await circleFor(c, token);
  return c.json({ recipientName: circle.recipient_name });
});

// FR-006, FR-010
invite.post('/pin', async (c) => {
  const { token, pin } = await readBody(c, pinBody);
  const circle = await circleFor(c, token);
  const counters = countersFor(
    `dev:${deviceId(c)}`,
    c.req.header('CF-Connecting-IP') ?? 'unknown',
    circle.id,
  );

  // FR-010, FR-026: the try is counted before the PIN is checked, so parallel guesses all count.
  const r = await reserveAttempt(c.env.DB, counters);
  if (r.locked) throw new AppError('pin_locked', { retryAt: r.until.toISOString() });

  if (!(await verifyPin(pin, circle.pin_salt, circle.pin_hash))) {
    const w = await wrongPin(c.env.DB, counters, r.counts);
    if (w.lockedUntil) throw new AppError('pin_locked', { retryAt: w.lockedUntil.toISOString() });
    const left = `${w.triesLeft} ${w.triesLeft === 1 ? 'try' : 'tries'} left.`;
    throw new AppError('pin_wrong', { triesLeft: w.triesLeft }, `That PIN isn't right. ${left}`);
  }

  await rightPin(c.env.DB, counters);
  const members = await activeMembers(c.env.DB, circle.id);
  const body: PinOk = {
    recipientName: circle.recipient_name,
    members: members.map((m) => ({ id: m.id, name: m.name })),
    joinTicket: await signTicket(
      c.env.SESSION_SECRET,
      ticketScope(circle),
      now().getTime() + TICKET_MS,
    ),
  };
  return c.json(body);
});

/**
 * What a join ticket is bound to: the invite link and the PIN. Rotating the link or changing the
 * PIN (FR-017) makes every ticket already handed out stop working at once. The PIN hash stays
 * inside the HMAC and is never sent anywhere.
 */
const ticketScope = (circle: { invite_token: string; pin_hash: string }) =>
  `${circle.invite_token}:${circle.pin_hash}`;

// FR-007, FR-008, FR-009, FR-024
invite.post('/join', async (c) => {
  const body = await readBody(c, joinBody);
  const circle = await circleFor(c, body.token);
  const ok = await verifyTicket(
    c.env.SESSION_SECRET,
    ticketScope(circle),
    body.joinTicket,
    now().getTime(),
  );
  if (!ok) throw new AppError('ticket_expired');

  let memberId: string;
  if (body.memberId !== undefined) {
    const m = await activeMember(c.env.DB, circle.id, body.memberId);
    if (!m) throw new AppError('member_not_found');
    memberId = m.id;
  } else {
    const v = validateName(body.newName ?? '');
    if (!v.ok) throw new AppError('name_invalid', { reason: v.reason });
    const members = await activeMembers(c.env.DB, circle.id);
    const key = nameKey(v.name);
    const same = members.find((m) => m.name_key === key);
    if (same)
      throw new AppError('name_taken', { existingMemberId: same.id, existingName: same.name });
    if (members.length >= MAX_MEMBERS) throw new AppError('circle_full');
    memberId = crypto.randomUUID();
    try {
      await c.env.DB.prepare(
        `INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at)
         VALUES (?, ?, ?, ?, 0, ?)`,
      )
        .bind(memberId, circle.id, normaliseName(v.name), key, nowIso())
        .run();
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = (await activeMembers(c.env.DB, circle.id)).find((m) => m.name_key === key);
      throw new AppError('name_taken', {
        existingMemberId: winner?.id,
        existingName: winner?.name,
      });
    }
  }

  // Replace any older session this phone still holds.
  const previous = await currentSessionHash(c);
  if (previous) await endSession(c, previous);
  await startSession(c, memberId);
  return c.json({ memberId }, 201);
});
