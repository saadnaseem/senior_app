// 018 (D-037): Google sign-in, the OpenID Connect code flow by hand. No Google script, no library
// beyond `jose` for the ID token (plan §1). Every call to Google goes through `outbound`.
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from 'jose';
import { now } from './clock';
import { randomToken } from './crypto';
import type { Env } from '../env';
import { outbound } from './outbound';

interface Addresses {
  auth: string;
  token: string;
  keys: string;
}
const GOOGLE: Addresses = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  keys: 'https://www.googleapis.com/oauth2/v3/certs',
};
/** The e2e stand-in for Google. Whatever the variable says, only an address on this computer. */
function addresses(env: Env): Addresses {
  const base = env.E2E_GOOGLE;
  if (!base || !/^http:\/\/localhost:\d+$/.test(base)) return GOOGLE;
  return { auth: `${base}/auth`, token: `${base}/token`, keys: `${base}/certs` };
}

/** FR-1801: on only where both secrets are set. */
export const googleOn = (env: Env): boolean =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const KEYS_MS = 60 * 60_000;

/** FR-1851: what one sign-in attempt carries, kept in a signed cookie until Google returns. */
export interface Attempt {
  state: string;
  nonce: string;
  verifier: string;
  /** When it started (ms): the server's own check of the 10 minutes, not only the cookie's age. */
  at: number;
}

export function newAttempt(): Attempt {
  return {
    state: randomToken(24),
    nonce: randomToken(24),
    verifier: randomToken(48),
    at: now().getTime(),
  };
}

async function challengeOf(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  let s = '';
  for (const b of new Uint8Array(hash)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** FR-1802, FR-1850: the address at Google, asking only for who the person is. */
export async function authorizeUrl(
  env: Env,
  redirectUri: string,
  attempt: Attempt,
): Promise<string> {
  const u = new URL(addresses(env).auth);
  u.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: await challengeOf(attempt.verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return u.toString();
}

/** Why a sign-in failed. Never carries a token, a code or an email (NFR-1801). */
export class GoogleError extends Error {
  constructor(public reason: 'exchange' | 'token' | 'unverified_email') {
    super(reason);
  }
}

/** FR-1853: the code is swapped for an ID token; access and refresh tokens are dropped here. */
export async function exchangeCode(
  env: Env,
  redirectUri: string,
  code: string,
  verifier: string,
): Promise<string> {
  let res: Response;
  try {
    res = await outbound(addresses(env).token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: env.GOOGLE_CLIENT_ID!,
        client_secret: env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }).toString(),
    });
  } catch {
    throw new GoogleError('exchange');
  }
  if (!res.ok) throw new GoogleError('exchange');
  const body = (await res.json().catch(() => null)) as { id_token?: unknown } | null;
  if (!body || typeof body.id_token !== 'string') throw new GoogleError('exchange');
  return body.id_token;
}

let keys: { set: JSONWebKeySet; at: number } | null = null;
export const _resetGoogleKeys = () => {
  keys = null;
};

async function googleKeys(env: Env, fresh: boolean): Promise<JSONWebKeySet> {
  const t = now().getTime();
  if (!fresh && keys && t - keys.at < KEYS_MS) return keys.set;
  const res = await outbound(addresses(env).keys);
  if (!res.ok) throw new GoogleError('token');
  const set = (await res.json()) as JSONWebKeySet;
  keys = { set, at: t };
  return set;
}

export interface GoogleIdentity {
  /** FR-1811: the only thing a Google account is known by. */
  sub: string;
  email: string;
  name: string;
}

/** FR-1852: signature, issuer, audience, expiry, nonce, and a verified email. */
export async function verifyIdToken(
  env: Env,
  idToken: string,
  nonce: string,
): Promise<GoogleIdentity> {
  const check = async (fresh: boolean) =>
    jwtVerify(idToken, createLocalJWKSet(await googleKeys(env, fresh)), {
      issuer: ISSUERS,
      audience: env.GOOGLE_CLIENT_ID!,
      requiredClaims: ['exp'],
      algorithms: ['RS256'],
      currentDate: now(),
    });
  let payload;
  try {
    try {
      ({ payload } = await check(false));
    } catch (err) {
      // Google rotates its keys: one retry with a fresh set when the key is not one we hold.
      if ((err as { code?: string }).code !== 'ERR_JWKS_NO_MATCHING_KEY') throw err;
      ({ payload } = await check(true));
    }
  } catch (err) {
    if (err instanceof GoogleError) throw err;
    throw new GoogleError('token');
  }
  if (typeof payload.sub !== 'string' || !payload.sub || payload.nonce !== nonce)
    throw new GoogleError('token');
  if (payload.email_verified !== true || typeof payload.email !== 'string')
    throw new GoogleError('unverified_email');
  return {
    sub: payload.sub,
    email: payload.email,
    name: typeof payload.name === 'string' ? payload.name : payload.email,
  };
}

/** An account no member points to is not kept. */
export const dropUnlinked = (db: D1Database) =>
  db.prepare(
    'DELETE FROM app_user WHERE NOT EXISTS (SELECT 1 FROM member m WHERE m.user_id = app_user.id)',
  );
