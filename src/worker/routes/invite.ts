import { Hono, type Context } from 'hono';
import { deviceLabel } from '../../shared/device';
import { nameKey, normaliseName, validateName } from '../../shared/names';
import {
  inviteLookupBody,
  joinBody,
  joinRequestBody,
  ownerBody,
  pinBody,
  requestCheckBody,
} from '../../shared/schemas';
import type { PinOk } from '../../shared/types';
import { now, nowIso } from '../lib/clock';
import { signTicket, timingSafeEqual, verifyPin, verifyTicket } from '../lib/crypto';
import {
  activeMember,
  activeMembers,
  getCircleByInvite,
  isUniqueViolation,
  MAX_MEMBERS,
} from '../lib/db';
import { AppError, readBody } from '../lib/http';
import { countersFor, reserveAttempt, rightPin, setupCounters, wrongPin } from '../lib/lockout';
import { membersOnPhone, phoneHash, REQUEST_MS } from '../lib/phone';
import {
  currentSessionHash,
  endSession,
  googleRules,
  startSession,
  waitUntil,
  type AppEnv,
} from '../lib/session';
import { courier, deliver } from '../lib/alerts';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import type { CircleRow } from '../lib/db';

export const invite = new Hono<AppEnv>();

const TICKET_MS = 10 * 60_000;

async function circleFor(c: Context<AppEnv>, token: string) {
  const circle = token.length >= 16 ? await getCircleByInvite(c.env.DB, token) : null;
  if (!circle) throw new AppError('invite_invalid'); // FR-023
  return circle;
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
  const phone = await phoneHash(c);
  // FR-056: the phone lockout counts against this phone's own mark.
  const counters = countersFor(
    `phone:${phone}`,
    c.req.header('CF-Connecting-IP') ?? 'unknown',
    circle.id,
  );

  // FR-010, FR-026: the try is counted before the PIN is checked, so parallel guesses all count.
  const r = await reserveAttempt(c.env.DB, counters);
  if (r.locked) {
    // FR-068: a family-wide lock reached by tries that raced past the limit is told too.
    if (r.circleLocked) waitUntil(c, tellAdminsLocked(c, circle, r.until));
    throw new AppError('pin_locked', { retryAt: r.until.toISOString() });
  }

  if (!(await verifyPin(pin, circle.pin_salt, circle.pin_hash))) {
    const w = await wrongPin(c.env.DB, counters, r.counts);
    // FR-065 (IMP-132): a family-wide pause is told to the admins once, when it starts.
    if (w.circleLocked && w.lockedUntil) waitUntil(c, tellAdminsLocked(c, circle, w.lockedUntil));
    if (w.lockedUntil) throw new AppError('pin_locked', { retryAt: w.lockedUntil.toISOString() });
    const left = `${w.triesLeft} ${w.triesLeft === 1 ? 'try' : 'tries'} left.`;
    throw new AppError('pin_wrong', { triesLeft: w.triesLeft }, `That PIN isn't right. ${left}`);
  }

  await rightPin(c.env.DB, counters);
  const [members, known, googleInstead] = await Promise.all([
    activeMembers(c.env.DB, circle.id),
    membersOnPhone(c.env.DB, phone),
    googleRules(c, circle.id),
  ]);
  const body: PinOk = {
    recipientName: circle.recipient_name,
    // FR-057: say which names have used this phone before.
    members: members.map((m) => ({
      id: m.id,
      name: m.name,
      isAdmin: m.is_admin === 1,
      onThisPhone: known.has(m.id),
    })),
    joinTicket: await signTicket(
      c.env.SESSION_SECRET,
      ticketScope(circle),
      now().getTime() + TICKET_MS,
    ),
    ...(googleInstead ? { googleInstead: true as const } : {}), // 018 FR-1840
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

/** The circle for a request that carries a join ticket (the PIN was entered in the last 10 min). */
async function ticketed(c: Context<AppEnv>, token: string, joinTicket: string) {
  const circle = await circleFor(c, token);
  const ok = await verifyTicket(
    c.env.SESSION_SECRET,
    ticketScope(circle),
    joinTicket,
    now().getTime(),
  );
  if (!ok) throw new AppError('ticket_expired');
  return circle;
}

async function existing(c: Context<AppEnv>, circleId: string, memberId: string) {
  const m = await activeMember(c.env.DB, circleId, memberId);
  if (!m) throw new AppError('member_not_found');
  return m;
}

/** Replace any older session this phone still holds, then sign it in. */
async function signIn(c: Context<AppEnv>, memberId: string) {
  const previous = await currentSessionHash(c);
  if (previous) await endSession(c, previous);
  await startSession(c, memberId);
  return c.json({ memberId }, 201);
}

// FR-007, FR-008, FR-009, FR-024, FR-057
invite.post('/join', async (c) => {
  const body = await readBody(c, joinBody);
  const circle = await ticketed(c, body.token, body.joinTicket);

  let memberId: string;
  if (body.memberId !== undefined) {
    const m = await existing(c, circle.id, body.memberId);
    // FR-057 (IMP-001, D-028): an existing name only on a phone that member has used before.
    if (!(await membersOnPhone(c.env.DB, await phoneHash(c))).has(m.id))
      throw new AppError('phone_not_known', { memberName: m.name });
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
      // FR-024 (IMP-250): the count is in the insert, so two joins at once cannot pass the limit.
      const added = await c.env.DB.prepare(
        `INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at)
         SELECT ?, ?, ?, ?, 0, ?
          WHERE (SELECT COUNT(*) FROM member WHERE circle_id = ? AND removed_at IS NULL) < ?`,
      )
        .bind(memberId, circle.id, normaliseName(v.name), key, nowIso(), circle.id, MAX_MEMBERS)
        .run();
      if (!added.meta.changes) throw new AppError('circle_full');
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = (await activeMembers(c.env.DB, circle.id)).find((m) => m.name_key === key);
      throw new AppError('name_taken', {
        existingMemberId: winner?.id,
        existingName: winner?.name,
      });
    }
  }

  return signIn(c, memberId);
});

// FR-058: ask an admin to let this phone in under an existing name. One request per phone.
invite.post('/request', async (c) => {
  const body = await readBody(c, joinRequestBody);
  const circle = await ticketed(c, body.token, body.joinTicket);
  const m = await existing(c, circle.id, body.memberId);
  const phone = await phoneHash(c);
  const id = crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM join_request WHERE phone_hash = ?').bind(phone),
    c.env.DB.prepare(
      'INSERT INTO join_request (id, member_id, phone_hash, created_at, device) VALUES (?, ?, ?, ?, ?)',
    ).bind(id, m.id, phone, nowIso(), deviceLabel(c.req.header('User-Agent'))), // FR-069
  ]);
  const admins = (await activeMembers(c.env.DB, circle.id)).filter((a) => a.is_admin === 1);
  return c.json({ requestId: id, memberName: m.name, adminNames: admins.map((a) => a.name) }, 201);
});

// FR-058, FR-059: the waiting phone checks. Only the phone that asked can pick the request up.
invite.post('/request/check', async (c) => {
  const body = await readBody(c, requestCheckBody);
  const circle = await circleFor(c, body.token);
  const row = await c.env.DB.prepare(
    `SELECT r.member_id, r.created_at, r.decision FROM join_request r
       JOIN member m ON m.id = r.member_id
      WHERE r.id = ? AND r.phone_hash = ? AND m.circle_id = ? AND m.removed_at IS NULL`,
  )
    .bind(body.requestId, await phoneHash(c), circle.id)
    .first<{ member_id: string; created_at: string; decision: string | null }>();
  if (!row || row.decision === 'used' || now().getTime() - Date.parse(row.created_at) > REQUEST_MS)
    throw new AppError('request_gone');
  if (row.decision === null) return c.json({ state: 'waiting' });
  if (row.decision === 'declined') return c.json({ state: 'declined' });
  // Approved: used once, by one request, even if the phone checks twice at the same moment.
  const used = await c.env.DB.prepare(
    "UPDATE join_request SET decision = 'used' WHERE id = ? AND decision = 'approved'",
  )
    .bind(body.requestId)
    .run();
  if (!used.meta.changes) throw new AppError('request_gone');
  return signIn(c, row.member_id);
});

// FR-060: the owner gets back in as an admin with the deployment's setup code.
invite.post('/owner', async (c) => {
  const body = await readBody(c, ownerBody);
  const circle = await ticketed(c, body.token, body.joinTicket);
  const m = await existing(c, circle.id, body.memberId);
  if (m.is_admin !== 1) throw new AppError('not_admin');
  if (await googleRules(c, circle.id)) throw new AppError('google_instead'); // 018 FR-1840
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
  return signIn(c, m.id);
});

/**
 * 001 FR-065 (IMP-132): too many wrong PINs paused joining for the whole family. The Telegram
 * group and each admin's phones are told, with when it ends and what to do. Nothing about who
 * tried or from where is sent.
 */
async function tellAdminsLocked(c: Context<AppEnv>, circle: CircleRow, until: Date) {
  try {
    const when = utcToLocal(until.getTime(), circle.time_zone);
    const today = utcToLocal(now().getTime(), circle.time_zone).date;
    const at = `${formatHHMM(when.hhmm)}${when.date === today ? '' : ' tomorrow'}`;
    const text = {
      title: 'Joining is paused',
      body: `Joining is paused until ${at}: someone entered the wrong PIN for ${circle.recipient_name}'s care chart many times. If that was not family, an admin can make a new invite link in Family.`,
      urgent: false,
    };
    const run = courier(c.env, circle, now().getTime());
    const notice = { doses: [], compose: () => text };
    await deliver(run, notice, { telegramOnly: true });
    const admins = (await activeMembers(c.env.DB, circle.id)).filter((m) => m.is_admin === 1);
    for (const a of admins) await deliver(run, notice, { member: a.id });
  } catch (err) {
    console.error(JSON.stringify({ event: 'pin_lock_notice_failed', error: String(err) }));
  }
}
