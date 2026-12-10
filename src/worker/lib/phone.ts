import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { nowIso } from './clock';
import { randomToken, sha256Hex } from './crypto';
import type { AppEnv } from './session';

/**
 * 001 FR-056 (IMP-001, D-028): each phone's own random mark. Server-set and HttpOnly, sent to
 * every /api route, kept 400 days and renewed whenever it is read. Only its SHA-256 is stored.
 */
export const PHONE_COOKIE = 'cc_phone';
const PHONE_DAYS = 400;

const hashes = new WeakMap<Request, Promise<string>>();

/** This phone's mark as a hash, issuing a new mark if the phone has none. */
export function phoneHash(c: Context<AppEnv>): Promise<string> {
  let h = hashes.get(c.req.raw);
  if (!h) {
    let raw = getCookie(c, PHONE_COOKIE);
    if (!raw || !/^[A-Za-z0-9_-]{22,64}$/.test(raw)) raw = randomToken(16);
    setCookie(c, PHONE_COOKIE, raw, {
      path: '/api',
      httpOnly: true,
      sameSite: 'Lax',
      secure: new URL(c.req.url).protocol === 'https:',
      maxAge: PHONE_DAYS * 86_400,
    });
    h = sha256Hex(raw);
    hashes.set(c.req.raw, h);
  }
  return h;
}

/** FR-056: remember that this member has used this phone. */
export const recordPhone = (db: D1Database, memberId: string, hash: string) =>
  db
    .prepare(
      'INSERT OR IGNORE INTO member_phone (member_id, phone_hash, created_at) VALUES (?, ?, ?)',
    )
    .bind(memberId, hash, nowIso());

/** FR-057: the members who have used this phone. */
export async function membersOnPhone(db: D1Database, hash: string): Promise<Set<string>> {
  const { results } = await db
    .prepare('SELECT member_id FROM member_phone WHERE phone_hash = ?')
    .bind(hash)
    .all<{ member_id: string }>();
  return new Set(results.map((r) => r.member_id));
}

/** FR-058: a request to let a phone in lasts 24 hours. */
export const REQUEST_MS = 24 * 3_600_000;
