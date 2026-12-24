// 018 (D-037): Google sign-in. The way out and back is `/auth/google/*` (FR-1850). The last step is
// under `/api`, because the phone's own mark (001 FR-056) is a cookie only `/api` gets (D-050).
import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from 'hono/cookie';
import type { GoogleResult } from '../../shared/google';
import { now, nowIso } from '../lib/clock';
import { randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { isUniqueViolation, type MemberRow } from '../lib/db';
import {
  authorizeUrl,
  dropUnlinked,
  exchangeCode,
  GoogleError,
  googleOn,
  newAttempt,
  verifyIdToken,
  type Attempt,
  type GoogleIdentity,
} from '../lib/google';
import { AppError } from '../lib/http';
import { networkOf, reserveAttempt } from '../lib/lockout';
import {
  checkGoogle,
  LINKED_ADMIN,
  requireSession,
  sessionAuth,
  startSession,
  type AppEnv,
} from '../lib/session';

const COOKIE_S = 10 * 60; // FR-1851
const ATTEMPT = 'cc_g';
const VERIFIED = 'cc_gv';
const PHONE = 'cc_gm';

/** The Google account that just came back, kept signed until it is used (10 minutes at most). */
interface Verified extends GoogleIdentity {
  at: number;
}

const secure = (c: Context<AppEnv>) => new URL(c.req.url).protocol === 'https:';
/** `__Host-` needs HTTPS; plain names only on a local http address. */
const cookieName = (c: Context<AppEnv>, name: string) => (secure(c) ? `__Host-${name}` : name);
const dropCookie = (c: Context<AppEnv>, name: string) =>
  deleteCookie(c, cookieName(c, name), { path: '/', secure: secure(c) });

const keep = (c: Context<AppEnv>, name: string, value: Attempt | Verified) =>
  setSignedCookie(c, cookieName(c, name), JSON.stringify(value), c.env.SESSION_SECRET, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax', // the return from Google is a cross-site navigation
    secure: secure(c),
    maxAge: COOKIE_S,
  });

/** One of the two cookies, if it is ours, whole and not older than 10 minutes. */
async function kept<T extends Attempt | Verified>(
  c: Context<AppEnv>,
  name: string,
  field: keyof T,
): Promise<T | null> {
  const raw = await getSignedCookie(c, c.env.SESSION_SECRET, cookieName(c, name));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as T;
    const age = now().getTime() - v.at;
    return typeof v[field] === 'string' && age >= 0 && age <= COOKIE_S * 1000 ? v : null;
  } catch {
    return null;
  }
}
const verified = (c: Context<AppEnv>) => kept<Verified>(c, VERIFIED, 'sub');

const redirectUri = (c: Context<AppEnv>) => `${new URL(c.req.url).origin}/auth/google/callback`;
/** Back to the app, with only the outcome in the address (NFR-1801). */
const back = (c: Context<AppEnv>, result: GoogleResult) => c.redirect(`/google?r=${result}`, 302);

// ---- /auth/google: the way to Google and back --------------------------------------------------

export const google = new Hono<AppEnv>();

// FR-1801: without the two secrets there is no Google sign-in at all.
google.use('/auth/google/*', async (c, next) => {
  if (!googleOn(c.env)) return c.text('Not found', 404);
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('Referrer-Policy', 'no-referrer');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('X-Content-Type-Options', 'nosniff');
});

/** FR-1854: 10 starts per phone and 30 per network in 15 minutes. */
async function tooManyStarts(c: Context<AppEnv>): Promise<boolean> {
  // The phone's own mark is not sent here, so starts are counted by a mark of their own.
  let mark = getCookie(c, PHONE);
  if (!mark || !/^[A-Za-z0-9_-]{22,64}$/.test(mark)) mark = randomToken(16);
  setCookie(c, PHONE, mark, {
    path: '/auth/google',
    httpOnly: true,
    sameSite: 'Lax',
    secure: secure(c),
    maxAge: 86_400,
  });
  const r = await reserveAttempt(c.env.DB, [
    { key: `google:phone:${await sha256Hex(mark)}`, limit: 10 },
    {
      key: `google:ip:${networkOf(c.req.header('CF-Connecting-IP') ?? 'unknown')}`,
      limit: 30,
      shared: true,
    },
  ]);
  return r.locked;
}

// FR-1850, FR-1851
google.get('/auth/google/start', async (c) => {
  if (await tooManyStarts(c)) return back(c, 'locked');
  const attempt = newAttempt();
  await keep(c, ATTEMPT, attempt);
  dropCookie(c, VERIFIED);
  return c.redirect(await authorizeUrl(c.env, redirectUri(c), attempt), 302);
});

// FR-1851 to FR-1854. Always answers with a redirect, so the code leaves the address bar (NFR-1801).
google.get('/auth/google/callback', async (c) => {
  const attempt = await kept<Attempt>(c, ATTEMPT, 'state');
  dropCookie(c, ATTEMPT);
  const started = now().getTime();
  let why: GoogleResult | null = null;
  const state = c.req.query('state') ?? '';
  const code = c.req.query('code');
  if (!attempt || !state || !timingSafeEqual(state, attempt.state)) why = 'state';
  else if (!code)
    why = 'cancelled'; // Cancel at Google comes back with `error`
  else {
    try {
      const idToken = await exchangeCode(c.env, redirectUri(c), code, attempt.verifier);
      const who = await verifyIdToken(c.env, idToken, attempt.nonce);
      await keep(c, VERIFIED, { ...who, at: now().getTime() });
    } catch (err) {
      if (!(err instanceof GoogleError)) throw err;
      why = err.reason === 'unverified_email' ? 'email' : 'failed';
    }
  }
  // NFR-1801: the outcome and the time taken; never the email, the code or a token.
  console.log(
    JSON.stringify({
      event: 'google_callback',
      ok: !why,
      ...(why && { why }),
      ms: now().getTime() - started,
    }),
  );
  return why ? back(c, why) : c.redirect('/api/google/finish', 302);
});

/** FR-1854: anything unexpected on the way still ends in the app with a plain message. */
function lost(c: Context<AppEnv>, err: Error) {
  console.error(JSON.stringify({ event: 'google_error', message: err.message }));
  return back(c, 'failed');
}
google.onError((err, c) => lost(c, err));

// ---- /api/google: what a verified account does here --------------------------------------------

export const googleApi = new Hono<AppEnv>();
googleApi.use('*', async (c, next) => {
  if (!googleOn(c.env)) return c.notFound();
  await next();
});

/** 018 FR-1814, FR-1831, FR-1833: what Family needs to know. */
export async function googleState(db: D1Database, circleId: string, m: MemberRow) {
  const row = await db
    .prepare(
      `SELECT (SELECT email FROM app_user WHERE id = ?) AS email,
              (SELECT COUNT(*) FROM (${LINKED_ADMIN})) AS n`,
    )
    .bind(m.user_id, circleId)
    .first<{ email: string | null; n: number }>();
  return { email: row?.email ?? null, linkedAdmins: row?.n ?? 0 };
}

/** The address and name are kept as Google last gave them, for display only (FR-1811). */
const seenAgain = (db: D1Database, v: Verified) =>
  db
    .prepare(
      'UPDATE app_user SET email = ?, display_name = ?, last_sign_in_at = ? WHERE google_sub = ?',
    )
    .bind(v.email, v.name, nowIso(), v.sub);

/** The active member this Google account is linked to, by `sub` alone (FR-1811). */
const linkedMember = (db: D1Database, sub: string) =>
  db
    .prepare(
      `SELECT m.id, m.name FROM member m JOIN app_user u ON u.id = m.user_id
        WHERE u.google_sub = ? AND m.removed_at IS NULL`,
    )
    .bind(sub)
    .first<{ id: string; name: string }>();

/**
 * Google came back with a verified account. On a phone that is signed in, it confirms its member
 * (FR-1830) or offers the link (FR-1810). On any other phone it signs the linked member in
 * (FR-1821). A GET is safe here: it acts only on the signed cookie the callback just set.
 */
googleApi.get('/finish', (c) => finish(c).catch((err: Error) => lost(c, err)));

async function finish(c: Context<AppEnv>) {
  const who = await verified(c);
  if (!who) return back(c, 'state');
  const db = c.env.DB;
  const auth = await sessionAuth(c);
  if (auth && !auth.member.user_id) return back(c, 'link'); // nothing is linked until they say so

  dropCookie(c, VERIFIED);
  const owner = await linkedMember(db, who.sub);
  if (auth) {
    if (owner?.id !== auth.member.id) return back(c, 'other');
    await db.batch([
      seenAgain(db, who),
      db
        .prepare('UPDATE session SET google_confirmed_at = ? WHERE id_hash = ?')
        .bind(new Date(who.at).toISOString(), auth.sessionHash),
    ]);
    return back(c, 'confirmed');
  }
  if (!owner) return back(c, 'not_linked'); // FR-1822: nothing was created
  await seenAgain(db, who).run();
  await startSession(c, owner.id, 'google');
  return back(c, 'in');
}

// FR-1810: the address the link sheet names.
googleApi.get('/pending', requireSession, async (c) => {
  const who = await verified(c);
  if (!who) throw new AppError('google_failed');
  return c.json({ email: who.email });
});

googleApi.post('/cancel', requireSession, (c) => {
  dropCookie(c, VERIFIED);
  return c.json({ ok: true });
});

// FR-1810 to FR-1813: the member said Link. Admin rights are not touched.
googleApi.post('/link', requireSession, async (c) => {
  const who = await verified(c);
  if (!who) throw new AppError('google_failed');
  const me = c.get('member');
  const db = c.env.DB;
  const taken = async () => {
    const other = await linkedMember(db, who.sub);
    return other && other.id !== me.id
      ? new AppError(
          'google_already_linked',
          {},
          `${who.email} is already linked to ${other.name}.`,
        )
      : null;
  };
  const other = await taken();
  if (other) throw other;
  const ts = nowIso();
  try {
    const [, linked] = await db.batch([
      db
        .prepare(
          `INSERT INTO app_user (id, google_sub, email, display_name, created_at, last_sign_in_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (google_sub) DO UPDATE SET email = excluded.email,
             display_name = excluded.display_name, last_sign_in_at = excluded.last_sign_in_at`,
        )
        .bind(crypto.randomUUID(), who.sub, who.email, who.name, ts, ts),
      db
        .prepare(
          `UPDATE member SET user_id = (SELECT id FROM app_user WHERE google_sub = ?)
            WHERE id = ? AND user_id IS NULL AND removed_at IS NULL`,
        )
        .bind(who.sub, me.id),
      // They signed in with it a moment ago, so this session is confirmed too (FR-1830).
      db
        .prepare(
          `UPDATE session SET google_confirmed_at = ? WHERE id_hash = ? AND EXISTS
             (SELECT 1 FROM member m JOIN app_user u ON u.id = m.user_id
               WHERE m.id = ? AND u.google_sub = ?)`,
        )
        .bind(new Date(who.at).toISOString(), c.get('sessionHash'), me.id, who.sub),
      dropUnlinked(db),
    ]);
    // FR-1812: one Google account per member.
    if (!linked?.meta.changes && (await linkedMember(db, who.sub))?.id !== me.id)
      throw new AppError(
        'google_already_linked',
        {},
        'You already have a Google account linked. Unlink it first.',
      );
  } catch (err) {
    if (isUniqueViolation(err)) throw (await taken()) ?? new AppError('google_already_linked');
    throw err;
  }
  dropCookie(c, VERIFIED);
  return c.json({ email: who.email });
});

// FR-1814, FR-1833. For an admin this is an admin tool (D-050): otherwise anyone holding an admin's
// phone could unlink the account and link their own.
googleApi.delete('/link', requireSession, async (c) => {
  const me = c.get('member');
  if (me.is_admin === 1) await checkGoogle(c);
  const db = c.env.DB;
  const mine = '(SELECT user_id FROM member WHERE id = ?)';
  const [res] = await db.batch([
    db
      .prepare(
        `UPDATE member SET user_id = NULL WHERE id = ? AND (is_admin = 0
           OR EXISTS (${LINKED_ADMIN} AND g.id != ?))`,
      )
      .bind(me.id, me.circle_id, me.id),
    // The account no longer speaks for them, so neither do the sessions it started or confirmed.
    db
      .prepare(
        `UPDATE session SET auth_method = 'pin', google_confirmed_at = NULL
          WHERE member_id = ? AND ${mine} IS NULL`,
      )
      .bind(me.id, me.id),
    dropUnlinked(db),
  ]);
  if (!res?.meta.changes) throw new AppError('last_google_admin');
  return c.json({ ok: true });
});
