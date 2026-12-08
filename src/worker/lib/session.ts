import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Env } from '../env';
import { now, nowIso } from './clock';
import { randomToken, sha256Hex } from './crypto';
import { getCircle, type CircleRow, type MemberRow } from './db';
import { AppError } from './http';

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
export async function startSession(c: Context<AppEnv>, memberId: string): Promise<void> {
  const raw = randomToken(32);
  const ts = nowIso();
  await c.env.DB.prepare(
    'INSERT INTO session (id_hash, member_id, created_at, last_used_at) VALUES (?, ?, ?, ?)',
  )
    .bind(await sha256Hex(raw), memberId, ts, ts)
    .run();
  await c.env.DB.prepare('UPDATE member SET last_seen_at = ? WHERE id = ?')
    .bind(ts, memberId)
    .run();
  await setSignedCookie(c, SESSION_COOKIE, raw, c.env.SESSION_SECRET, cookieOptions(c));
}

export async function currentSessionHash(c: Context<AppEnv>): Promise<string | null> {
  const raw = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
  return raw ? sha256Hex(raw) : null;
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

/** FR-012: every circle route needs a live session for an active member. */
export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const sessionHash = await currentSessionHash(c);
  if (!sessionHash) throw new AppError('not_signed_in');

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

  // Roll the 90-day window and "last active", at most every 5 minutes.
  if (t - lastUsed > TOUCH_EVERY_MS) {
    const ts = new Date(t).toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE session SET last_used_at = ? WHERE id_hash = ?').bind(
        ts,
        sessionHash,
      ),
      c.env.DB.prepare('UPDATE member SET last_seen_at = ? WHERE id = ?').bind(ts, row.id),
    ]);
    row.last_seen_at = ts;
    const raw = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
    if (raw) await setSignedCookie(c, SESSION_COOKIE, raw, c.env.SESSION_SECRET, cookieOptions(c));
  }

  const { s_last_used_at: _ignored, ...member } = row;
  void _ignored;
  c.set('member', member);
  c.set('circle', circle);
  c.set('sessionHash', sessionHash);
  await next();
};

/** FR-021: admin-only routes. Reads is_admin fresh each request (FR-019). */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.get('member').is_admin !== 1) throw new AppError('not_admin');
  await next();
};
