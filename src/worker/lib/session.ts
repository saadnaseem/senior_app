import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Env } from '../env';
import { now, nowIso } from './clock';
import { randomToken, sha256Hex } from './crypto';
import { getCircle, type CircleRow, type MemberRow } from './db';
import { googleOn } from './google';
import { AppError } from './http';
import { phoneHash, recordPhone } from './phone';

export const SESSION_COOKIE = 'cc_session';
export const SESSION_DAYS = 90;
const DAY_MS = 86_400_000;
const TOUCH_EVERY_MS = 5 * 60_000;

export type AppEnv = {
  Bindings: Env;
  Variables: { member: MemberRow; circle: CircleRow; sessionHash: string };
};

function cookieOptions(c: Context) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: SESSION_DAYS * 86_400,
  };
}

/** Start a session for this phone and set the cookie (FR-007, FR-011). */
export async function startSession(
  c: Context<AppEnv>,
  memberId: string,
  method: 'pin' | 'google' = 'pin', // 018 FR-1823
  /** Writes that must land with the session or not at all (001 FR-002: setup). */
  first: D1PreparedStatement[] = [],
): Promise<void> {
  const raw = randomToken(32);
  const ts = nowIso();
  const [idHash, phone] = await Promise.all([sha256Hex(raw), phoneHash(c)]);
  await c.env.DB.batch([
    ...first,
    c.env.DB.prepare(
      'INSERT INTO session (id_hash, member_id, created_at, last_used_at, auth_method) VALUES (?, ?, ?, ?, ?)',
    ).bind(idHash, memberId, ts, ts, method),
    c.env.DB.prepare('UPDATE member SET last_seen_at = ? WHERE id = ?').bind(ts, memberId),
    // 001 FR-056: this member has now used this phone.
    recordPhone(c.env.DB, memberId, phone),
  ]);
  await setSignedCookie(c, SESSION_COOKIE, raw, c.env.SESSION_SECRET, cookieOptions(c));
}

/** The request's cookie never changes, so its hash is worked out once per request. */
const hashes = new WeakMap<Request, Promise<string | null>>();

export function currentSessionHash(c: Context<AppEnv>): Promise<string | null> {
  let h = hashes.get(c.req.raw);
  if (!h) {
    h = getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE).then((raw) =>
      raw ? sha256Hex(raw) : null,
    );
    hashes.set(c.req.raw, h);
  }
  return h;
}

/** FR-012: a route that reads its body before readAhead answers `not_signed_in` first. */
export async function requireCookie(c: Context<AppEnv>): Promise<void> {
  if (!(await currentSessionHash(c))) throw new AppError('not_signed_in');
}

export async function endSession(c: Context<AppEnv>, sessionHash: string): Promise<void> {
  await c.env.DB.prepare(
    'UPDATE session SET revoked_at = ? WHERE id_hash = ? AND revoked_at IS NULL',
  )
    .bind(nowIso(), sessionHash)
    .run();
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export async function endAllSessions(db: D1Database, memberId: string): Promise<void> {
  await db
    .prepare('UPDATE session SET revoked_at = ? WHERE member_id = ? AND revoked_at IS NULL')
    .bind(nowIso(), memberId)
    .run();
}

interface SessionRow {
  last_used_at: string;
}

export interface Auth {
  member: MemberRow;
  circle: CircleRow;
  sessionHash: string;
}

/**
 * NFR-208 (IMP-093): the last circle this isolate saw, so read-only work can start alongside the
 * sign-in check. Only a guess: `readAhead` compares it with the fresh row and redoes the work if
 * the circle or its time zone changed.
 */
let lastCircle: { id: string; time_zone: string } | null = null;
export const _resetCircleGuess = () => {
  lastCircle = null;
};

/** FR-012: a live session for an active member, or `not_signed_in`. */
async function authenticate(c: Context<AppEnv>, sessionHash: string): Promise<Auth> {
  // 003 FR-221: both lookups at once, not one after the other.
  const [row, circle] = await Promise.all([
    c.env.DB.prepare(
      `SELECT s.last_used_at AS s_last_used_at, m.*
         FROM session s JOIN member m ON m.id = s.member_id
        WHERE s.id_hash = ? AND s.revoked_at IS NULL AND m.removed_at IS NULL`,
    )
      .bind(sessionHash)
      .first<MemberRow & { s_last_used_at: SessionRow['last_used_at'] }>(),
    getCircle(c.env.DB),
  ]);
  if (!row) {
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    throw new AppError('not_signed_in');
  }

  const t = now().getTime();
  const lastUsed = Date.parse(row.s_last_used_at);
  if (t - lastUsed > SESSION_DAYS * DAY_MS) {
    await endSession(c, sessionHash);
    throw new AppError('not_signed_in');
  }

  if (!circle) throw new AppError('not_signed_in');
  lastCircle = { id: circle.id, time_zone: circle.time_zone };

  // Roll the 90-day window and "last active", at most every 5 minutes. NFR-208: the cookie is
  // set now; the two writes go out after the reply, off the tap's path.
  if (t - lastUsed > TOUCH_EVERY_MS) {
    const ts = new Date(t).toISOString();
    const touch = c.env.DB.batch([
      c.env.DB.prepare('UPDATE session SET last_used_at = ? WHERE id_hash = ?').bind(
        ts,
        sessionHash,
      ),
      c.env.DB.prepare('UPDATE member SET last_seen_at = ? WHERE id = ?').bind(ts, row.id),
    ]).catch((err: Error) =>
      console.error(JSON.stringify({ event: 'session_touch_failed', message: err.message })),
    );
    waitUntil(c, touch);
    row.last_seen_at = ts;
    const raw = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
    if (raw) await setSignedCookie(c, SESSION_COOKIE, raw, c.env.SESSION_SECRET, cookieOptions(c));
  }

  const { s_last_used_at: _ignored, ...member } = row;
  void _ignored;
  c.set('member', member);
  c.set('circle', circle);
  c.set('sessionHash', sessionHash);
  return { member, circle, sessionHash };
}

/** `waitUntil` where there is an execution context (not in some unit tests). */
export function waitUntil(c: Context<AppEnv>, p: Promise<unknown>) {
  try {
    c.executionCtx.waitUntil(p);
  } catch {
    void p;
  }
}

/** FR-012: every circle route needs a live session for an active member. */
export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const sessionHash = await currentSessionHash(c);
  if (!sessionHash) throw new AppError('not_signed_in');
  await authenticate(c, sessionHash);
  await next();
};

/**
 * NFR-208 (IMP-093): the sign-in check and `read` in the same round trip. `read` MUST only read:
 * it starts before the session is confirmed. Its result is used only once the session is valid
 * and the circle it guessed is still the circle (same id and time zone); otherwise it runs again
 * with the fresh circle, and a failed sign-in throws `not_signed_in` and drops the result.
 * The cookie's signature is checked first, so nothing is read for a forged or missing cookie.
 */
export async function readAhead<T>(
  c: Context<AppEnv>,
  read: (circle: { id: string; time_zone: string }) => Promise<T>,
): Promise<{ auth: Auth; result: T }> {
  const sessionHash = await currentSessionHash(c);
  if (!sessionHash) throw new AppError('not_signed_in');
  const guess = lastCircle;
  if (!guess) {
    const auth = await authenticate(c, sessionHash);
    return { auth, result: await read(auth.circle) };
  }
  const early = read(guess).then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  const auth = await authenticate(c, sessionHash);
  const done = await early;
  if (auth.circle.id !== guess.id || auth.circle.time_zone !== guess.time_zone) {
    return { auth, result: await read(auth.circle) };
  }
  if (!done.ok) throw done.error;
  return { auth, result: done.value };
}

/** 014: the signed-in member for a page (not an API route), or null instead of `not_signed_in`. */
export async function sessionAuth(c: Context<AppEnv>): Promise<Auth | null> {
  const sessionHash = await currentSessionHash(c);
  if (!sessionHash) return null;
  try {
    return await authenticate(c, sessionHash);
  } catch (err) {
    if (err instanceof AppError && err.code === 'not_signed_in') return null;
    throw err;
  }
}

/** 018 FR-1830: how long a "confirm with Google" lasts on a session started with the PIN. */
export const CONFIRM_MS = 30 * 60_000;

/** 018: SQL: an active admin of the bound circle has a Google account linked. */
export const LINKED_ADMIN = `SELECT 1 FROM member g WHERE g.circle_id = ? AND g.is_admin = 1
  AND g.user_id IS NOT NULL AND g.removed_at IS NULL`;

/** 018 FR-1830, FR-1840: whether admin tools and recovery go through Google in this circle. */
export async function googleRules(c: Context<AppEnv>, circleId: string): Promise<boolean> {
  if (!googleOn(c.env)) return false; // FR-1801
  return Boolean(await c.env.DB.prepare(LINKED_ADMIN).bind(circleId).first());
}

/**
 * FR-021: the member is an admin (read fresh each request, FR-019). 018 FR-1830: and once an admin
 * of the circle has linked Google, this session was started with Google, or its member confirmed
 * with Google in the last 30 minutes. Where Google is off, only the first part applies.
 */
export async function checkAdmin(c: Context<AppEnv>): Promise<void> {
  if (c.get('member').is_admin !== 1) throw new AppError('not_admin');
  await checkGoogle(c);
}

/** 018 FR-1830: the Google half of `checkAdmin`. */
export async function checkGoogle(c: Context<AppEnv>): Promise<void> {
  if (!googleOn(c.env)) return;
  const s = await c.env.DB.prepare(
    `SELECT auth_method, google_confirmed_at, EXISTS (${LINKED_ADMIN}) AS linked
       FROM session WHERE id_hash = ?`,
  )
    .bind(c.get('circle').id, c.get('sessionHash'))
    .first<{ auth_method: string; google_confirmed_at: string | null; linked: number }>();
  if (s && (!s.linked || s.auth_method === 'google')) return;
  const at = s?.google_confirmed_at ? Date.parse(s.google_confirmed_at) : 0;
  if (now().getTime() - at > CONFIRM_MS) throw new AppError('google_needed');
}

/** FR-021: admin-only routes. */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  await checkAdmin(c);
  await next();
};
