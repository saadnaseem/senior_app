import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import README from '../../README.md?raw';
import { _resetGoogleKeys } from '../../src/worker/lib/google';
import { setOutbound } from '../../src/worker/lib/outbound';
import { DAY, MIN, PIN, Phone, SETUP, enterPin, freezeClock, joinAs, setupCircle } from './helpers';

const CLIENT = 'test-client-id.apps.googleusercontent.com';
const withGoogle = { ...env, GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: 'test-google-secret' };
const T0 = new Date('2026-12-23T10:00:00Z');

interface Claims {
  iss?: string;
  aud?: string;
  sub?: string;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
  exp?: number;
  name?: string;
}

/** A stand-in for Google: its own signing key, key set and token endpoint. */
async function fakeGoogle() {
  const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  const seen: { tokenBody?: URLSearchParams; idToken?: string } = {};
  let claims: Claims = {};
  let signWith = privateKey;
  setOutbound(async (url, init) => {
    if (url.endsWith('/certs')) return Response.json({ keys: [jwk] });
    if (url.endsWith('/token')) {
      seen.tokenBody = new URLSearchParams(String(init?.body));
      const idToken = await new SignJWT({
        nonce: claims.nonce,
        email: claims.email ?? 'omar@example.test',
        email_verified: claims.email_verified ?? true,
        name: claims.name ?? 'Omar N',
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(claims.iss ?? 'https://accounts.google.com')
        .setAudience(claims.aud ?? CLIENT)
        .setSubject(claims.sub ?? 'google-sub-1')
        .setIssuedAt(Math.floor(T0.getTime() / 1000))
        .setExpirationTime(claims.exp ?? Math.floor(T0.getTime() / 1000) + 3600)
        .sign(signWith);
      seen.idToken = idToken;
      return Response.json({
        id_token: idToken,
        access_token: 'g-access',
        refresh_token: 'g-refresh',
      });
    }
    return new Response('unexpected', { status: 500 });
  });
  return {
    seen,
    set: (c: Claims) => (claims = c),
    async signWithAnotherKey() {
      signWith = (await generateKeyPair('RS256')).privateKey;
    },
  };
}

type Google = Awaited<ReturnType<typeof fakeGoogle>>;
let g: Google;
let advance: (ms: number) => void;

function phone(ip?: string) {
  const p = new Phone(ip);
  p.env = withGoogle;
  return p;
}

/** Start at our app, then come back from "Google" with the state it was given, and finish. */
async function roundTrip(p: Phone, claims: Claims = {}) {
  const start = await p.req('GET', '/auth/google/start');
  const at = new URL(start.headers.get('Location')!);
  g.set({ nonce: at.searchParams.get('nonce')!, ...claims });
  const back = await p.req(
    'GET',
    `/auth/google/callback?code=abc&state=${at.searchParams.get('state')}`,
  );
  let last = back;
  if (back.headers.get('Location') === '/api/google/finish')
    last = await p.req('GET', '/api/google/finish');
  return { back, result: last.headers.get('Location')!.replace('/google?r=', '') };
}
const link = async (p: Phone, claims: Claims = {}) => {
  expect((await roundTrip(p, claims)).result).toBe('link');
  return p.req('POST', '/api/google/link');
};
const me = async (p: Phone) => (await p.req('GET', '/api/me')).body;
const count = (table: string) =>
  env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>('n');
const code = (r: { body: { error?: { code: string } } }) => r.body.error?.code;

/** Omar (admin) and Bilal (member), each on a phone signed in with the PIN. */
async function family() {
  const { owner, token, ownerId } = await setupCircle();
  owner.env = withGoogle;
  const bilal = phone('203.0.113.2');
  const bilalId = (await joinAs(bilal, token, { newName: 'Bilal' })).body.memberId as string;
  return { owner, ownerId, token, bilal, bilalId };
}
const OMAR = { sub: 'sub-omar', email: 'omar@example.test' };
const BILAL = { sub: 'sub-bilal', email: 'bilal@example.test' };

beforeEach(async () => {
  advance = freezeClock(T0.getTime());
  _resetGoogleKeys();
  g = await fakeGoogle();
});
afterEach(() => vi.restoreAllMocks());

describe('018 the trip to Google and back', () => {
  it('FR-1801: without both secrets nothing about Google is served or said', async () => {
    const { owner, token } = await setupCircle();
    for (const only of [{}, { GOOGLE_CLIENT_ID: CLIENT }, { GOOGLE_CLIENT_SECRET: 'x' }]) {
      owner.env = { ...env, ...only };
      for (const path of ['/auth/google/start', '/auth/google/callback', '/api/google/finish'])
        expect((await owner.req('GET', path)).status).toBe(404);
      expect((await owner.req('GET', '/api/google/pending')).status).toBe(404);
      expect((await owner.req('POST', '/api/google/link')).status).toBe(404);
      expect((await owner.req('DELETE', '/api/google/link')).status).toBe(404);
      expect(await me(owner)).not.toHaveProperty('google');
      expect((await owner.req('GET', '/api/setup/status')).body).toEqual({ setupNeeded: false });
      expect((await enterPin(new Phone(), token)).body).not.toHaveProperty('googleInstead');
    }
  });

  it('FR-1801: turned off again, admin tools and recovery work as before for linked admins', async () => {
    const { owner, ownerId, token } = await family();
    await link(owner, OMAR);
    owner.env = env;
    advance(DAY);
    expect((await owner.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
    void token;
    const { inviteUrl } = (await owner.req('GET', '/api/circle/invite')).body;
    const fresh = new Phone('203.0.113.9');
    const now = inviteUrl.split('/join/')[1];
    const { joinTicket } = (await enterPin(fresh, now)).body;
    const r = await fresh.req('POST', '/api/invite/owner', {
      token: now,
      joinTicket,
      memberId: ownerId,
      setupCode: SETUP.setupCode,
    });
    expect(r.status).toBe(201);
  });

  it('FR-1802, FR-1850, FR-1851: start redirects to Google asking only for who the person is', async () => {
    const r = await phone().req('GET', '/auth/google/start');
    expect(r.status).toBe(302);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    const at = new URL(r.headers.get('Location')!);
    expect(at.origin + at.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(at.searchParams.get('scope')).toBe('openid email profile');
    expect(at.searchParams.get('response_type')).toBe('code');
    expect(at.searchParams.get('client_id')).toBe(CLIENT);
    expect(at.searchParams.get('redirect_uri')).toBe('https://care.test/auth/google/callback');
    expect(at.searchParams.get('code_challenge_method')).toBe('S256');
    for (const k of ['state', 'nonce', 'code_challenge'])
      expect(at.searchParams.get(k)!.length).toBeGreaterThanOrEqual(32);
    const cookie = r.headers.getSetCookie().find((c) => c.startsWith('__Host-cc_g='))!;
    for (const part of [/HttpOnly/i, /Secure/i, /SameSite=Lax/i, /Max-Age=600/i, /Path=\/;/i])
      expect(cookie).toMatch(part);
    expect(at.toString()).not.toContain('verifier'); // the verifier itself never goes there
  });

  it('FR-1850: the stand-in address is used only when it is on this computer', async () => {
    const p = phone();
    for (const [E2E_GOOGLE, host] of [
      ['http://localhost:9', 'localhost:9'],
      ['https://evil.example', 'accounts.google.com'],
      ['http://localhost:9.evil.example', 'accounts.google.com'],
    ] as const) {
      p.env = { ...withGoogle, E2E_GOOGLE };
      const r = await p.req('GET', '/auth/google/start');
      expect(new URL(r.headers.get('Location')!).host).toBe(host);
    }
  });

  it('FR-1851: a wrong, missing or replayed state is refused and nothing is exchanged', async () => {
    const p = phone();
    const start = await p.req('GET', '/auth/google/start');
    const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
    const other = phone('203.0.113.8');
    const at = async (who: Phone, q: string) =>
      (await who.req('GET', `/auth/google/callback?code=abc${q}`)).headers.get('Location');
    expect(await at(p, '&state=not-the-state')).toBe('/google?r=state');
    expect([...p.cookies.keys()]).not.toContain('__Host-cc_g');
    // The attempt was used up by the first return: the right state no longer works.
    expect(await at(p, `&state=${state}`)).toBe('/google?r=state');
    await p.req('GET', '/auth/google/start');
    expect(await at(p, '')).toBe('/google?r=state');
    // Another phone that never started cannot finish.
    expect(await at(other, `&state=${state}`)).toBe('/google?r=state');
    expect(g.seen.tokenBody).toBeUndefined();
  });

  it('FR-1851: the 10 minutes are checked by the server, not only by the cookie', async () => {
    const { owner } = await family();
    const start = await owner.req('GET', '/auth/google/start');
    const at = new URL(start.headers.get('Location')!);
    advance(10 * MIN + 1);
    const late = await owner.req(
      'GET',
      `/auth/google/callback?code=abc&state=${at.searchParams.get('state')}`,
    );
    expect(late.headers.get('Location')).toBe('/google?r=state');
    expect((await roundTrip(owner, OMAR)).result).toBe('link');
    advance(10 * MIN + 1);
    expect(code(await owner.req('POST', '/api/google/link'))).toBe('google_failed');
  });

  it.each([
    ['wrong issuer', { iss: 'https://accounts.example.test' }, 'failed'],
    ['wrong audience', { aud: 'someone-else' }, 'failed'],
    ['expired', { exp: Math.floor(T0.getTime() / 1000) - 60 }, 'failed'],
    ['wrong nonce', { nonce: 'another-nonce' }, 'failed'],
    ['unverified email', { email_verified: false }, 'email'],
  ] as const)('FR-1852: %s is refused, even for a linked account', async (_n, bad, why) => {
    const { owner } = await family();
    await link(owner, OMAR);
    const p = phone('203.0.113.8');
    expect((await roundTrip(p, { ...OMAR, ...bad })).result).toBe(why);
    expect(p.cookies.has('cc_session')).toBe(false);
  });

  it('FR-1852: a token signed by another key is refused', async () => {
    const { owner } = await family();
    await link(owner, OMAR);
    await g.signWithAnotherKey();
    expect((await roundTrip(phone('203.0.113.8'), OMAR)).result).toBe('failed');
  });

  it('FR-1853: the PKCE verifier is sent, and no Google token is kept or sent on', async () => {
    const { owner } = await family();
    const { back } = await roundTrip(owner, OMAR);
    const cookies = [...owner.cookies.values()].map(decodeURIComponent).join('\n');
    await owner.req('POST', '/api/google/link');
    await roundTrip(phone('203.0.113.8'), OMAR);
    expect(g.seen.tokenBody!.get('code_verifier')!.length).toBeGreaterThanOrEqual(43);
    expect(g.seen.tokenBody!.get('grant_type')).toBe('authorization_code');
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'",
    ).all<{ name: string }>();
    let kept = cookies + back.text;
    for (const t of results)
      kept += JSON.stringify((await env.DB.prepare(`SELECT * FROM "${t.name}"`).all()).results);
    expect(kept).toContain('sub-omar'); // the check does look at the account
    for (const secret of ['g-access', 'g-refresh', g.seen.idToken!])
      expect(kept).not.toContain(secret);
  });

  it('FR-1854: Cancel at Google changes nothing and says so', async () => {
    const p = phone();
    const start = await p.req('GET', '/auth/google/start');
    const state = new URL(start.headers.get('Location')!).searchParams.get('state')!;
    const r = await p.req('GET', `/auth/google/callback?error=access_denied&state=${state}`);
    expect(r.headers.get('Location')).toBe('/google?r=cancelled');
    expect(g.seen.tokenBody).toBeUndefined();
  });

  it('FR-1854: Google not answering ends in the app, not on an error page', async () => {
    setOutbound(async () => new Response('down', { status: 503 }));
    expect((await roundTrip(phone())).result).toBe('failed');
  });

  it('FR-1854: the 11th start from one phone, and the 31st from one network, wait 15 minutes', async () => {
    const to = async (p: Phone) =>
      (await p.req('GET', '/auth/google/start')).headers.get('Location')!;
    const p = phone();
    for (let i = 0; i < 10; i++) expect(await to(p)).toContain('accounts.google.com');
    expect(await to(p)).toBe('/google?r=locked');
    for (let i = 0; i < 20; i++) expect(await to(phone())).toContain('accounts.google.com');
    expect(await to(phone())).toBe('/google?r=locked');
    expect(await to(phone('203.0.113.77'))).toContain('accounts.google.com');
    advance(15 * MIN + 1);
    expect(await to(p)).toContain('accounts.google.com');
  });

  it('NFR-1801: no secret, code, state, token, sub or email in logs or our addresses', async () => {
    const lines: string[] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const)
      vi.spyOn(console, level).mockImplementation((...a: unknown[]) => {
        lines.push(a.map(String).join(' '));
      });
    const { owner } = await family();
    const start = await owner.req('GET', '/auth/google/start');
    const at = new URL(start.headers.get('Location')!);
    const { back, result } = await roundTrip(owner, OMAR);
    await owner.req('POST', '/api/google/link');
    await roundTrip(phone('203.0.113.8'), { ...OMAR, aud: 'someone-else' });
    expect(lines.join('\n')).toContain('google_callback');
    const all = [...lines, back.headers.get('Location'), result].join('\n');
    for (const secret of [
      'test-google-secret',
      'abc',
      at.searchParams.get('state')!,
      g.seen.idToken!,
      'sub-omar',
      'omar@example.test',
    ])
      expect(all).not.toContain(secret);
  });
});

describe('018 linking and signing in', () => {
  it('FR-1810: nothing is linked until Link; Cancel leaves nothing to link', async () => {
    const { owner } = await family();
    expect((await roundTrip(owner, OMAR)).result).toBe('link');
    expect(await count('app_user')).toBe(0);
    expect((await owner.req('GET', '/api/google/pending')).body).toEqual({ email: OMAR.email });
    await owner.req('POST', '/api/google/cancel');
    expect(code(await owner.req('POST', '/api/google/link'))).toBe('google_failed');
    expect((await me(owner)).google).toEqual({ email: null, linkedAdmins: 0 });

    expect((await link(owner, OMAR)).status).toBe(200);
    expect((await me(owner)).google).toEqual({ email: OMAR.email, linkedAdmins: 1 });
  });

  it('FR-1811: only sub counts: the same email with another sub, or a matching name, is nobody', async () => {
    const { owner } = await family();
    await link(owner, OMAR);
    const p = phone('203.0.113.8');
    expect((await roundTrip(p, { ...OMAR, sub: 'sub-else' })).result).toBe('not_linked');
    expect((await roundTrip(p, { ...BILAL, name: 'Bilal' })).result).toBe('not_linked');
    // And the same sub with a new address is still Omar, shown with the new address.
    expect((await roundTrip(p, { ...OMAR, email: 'new@example.test' })).result).toBe('in');
    expect((await me(p)).google.email).toBe('new@example.test');
  });

  it('FR-1812: one Google account, one member, and the other name is said', async () => {
    const { owner, bilal } = await family();
    await link(owner, OMAR);
    const r = await link(bilal, OMAR);
    expect(r.status).toBe(409);
    expect(r.body.error.message).toBe('omar@example.test is already linked to Omar.');
    expect((await me(bilal)).google.email).toBeNull();
    // Two tabs: the second account arrives after the first one was linked.
    expect((await roundTrip(bilal, BILAL)).result).toBe('link');
    const tab = phone('203.0.113.2');
    tab.cookies = new Map(bilal.cookies);
    expect((await roundTrip(tab, { sub: 'sub-3', email: 'third@example.test' })).result).toBe(
      'link',
    );
    expect((await bilal.req('POST', '/api/google/link')).status).toBe(200);
    expect(code(await tab.req('POST', '/api/google/link'))).toBe('google_already_linked');
    expect((await me(bilal)).google.email).toBe(BILAL.email);
    expect(await count('app_user')).toBe(2); // the refused account is not kept
  });

  it('FR-1813: a member links and is still not an admin', async () => {
    const { owner, bilal } = await family();
    expect((await link(bilal, BILAL)).status).toBe(200);
    expect((await me(bilal)).member.isAdmin).toBe(false);
    expect(code(await bilal.req('POST', '/api/circle/invite/rotate'))).toBe('not_admin');
    // A linked member is not a linked admin: admin tools stay as they were.
    expect((await owner.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
  });

  it('FR-1814: unlink works for a member and is refused for the last linked admin', async () => {
    const { owner, bilal } = await family();
    await link(owner, OMAR);
    await link(bilal, BILAL);
    expect((await bilal.req('DELETE', '/api/google/link')).status).toBe(200);
    expect((await me(bilal)).google.email).toBeNull();
    expect((await roundTrip(phone('203.0.113.8'), BILAL)).result).toBe('not_linked');
    const r = await owner.req('DELETE', '/api/google/link');
    expect(r.status).toBe(409);
    expect(r.body.error.message).toBe('Link another admin first.');
    expect((await me(owner)).google.email).toBe(OMAR.email);
    expect(await count('app_user')).toBe(1);
  });

  it('FR-1814: an admin unlinks only after confirming, and old Google sessions stop counting', async () => {
    const { owner, bilal, bilalId } = await family();
    await link(owner, OMAR);
    await owner.req('PATCH', `/api/members/${bilalId}`, { isAdmin: true });
    await link(bilal, BILAL);
    const second = phone('203.0.113.8');
    expect((await roundTrip(second, OMAR)).result).toBe('in');
    advance(31 * MIN);
    expect(code(await owner.req('DELETE', '/api/google/link'))).toBe('google_needed');
    expect((await second.req('DELETE', '/api/google/link')).status).toBe(200);
    expect(code(await second.req('POST', '/api/circle/invite/rotate'))).toBe('google_needed');
  });

  it('FR-1821, FR-1823: a linked account signs in on a new phone with no PIN and no Let in', async () => {
    const { owner, ownerId, token } = await family();
    await link(owner, OMAR);
    const p = phone('203.0.113.8');
    await enterPin(p, token); // the phone has its own mark already
    const mark = p.cookies.get('cc_phone');
    expect((await roundTrip(p, OMAR)).result).toBe('in');
    expect((await me(p)).member.name).toBe('Omar');
    expect(p.cookies.get('cc_phone')).toBe(mark); // FR-056: the same phone as before
    const { members } = (await enterPin(p, token)).body;
    expect(members.find((m: { id: string }) => m.id === ownerId).onThisPhone).toBe(true);
    const { results } = await env.DB.prepare(
      'SELECT auth_method FROM session ORDER BY auth_method',
    ).all<{ auth_method: string }>();
    expect(results.map((r) => r.auth_method)).toEqual(['google', 'pin', 'pin']);
  });

  it('FR-1822: an unlinked account creates nothing', async () => {
    await family();
    const before = [await count('member'), await count('session'), await count('app_user')];
    const p = phone('203.0.113.8');
    expect((await roundTrip(p)).result).toBe('not_linked');
    expect(p.cookies.has('cc_session')).toBe(false);
    expect([await count('member'), await count('session'), await count('app_user')]).toEqual(
      before,
    );
  });

  it('FR-1821: a removed member cannot come back with Google, and their account is forgotten', async () => {
    const { owner, bilal, bilalId } = await family();
    await link(bilal, BILAL);
    expect((await owner.req('DELETE', `/api/members/${bilalId}`)).status).toBe(200);
    expect(await count('app_user')).toBe(0);
    expect((await roundTrip(phone('203.0.113.8'), BILAL)).result).toBe('not_linked');
  });
});

describe('018 admin tools', () => {
  /** Every admin route, with a body it would accept. */
  const tools = (memberId: string): [string, string, unknown?][] => [
    ['POST', '/api/circle/invite/rotate'],
    ['POST', '/api/circle/pin', { newPin: PIN }],
    ['PATCH', `/api/members/${memberId}`, { isAdmin: true }],
    ['PATCH', `/api/members/${memberId}`, { isAdmin: false }],
    ['POST', '/api/members/requests/none', { letIn: false }],
    ['POST', '/api/alerts/bp-limit', { systolic: 180, diastolic: 110 }],
    ['POST', '/api/alerts/summary', { hour: 21 }],
    ['GET', '/api/alerts/telegram/groups'],
    ['POST', '/api/alerts/telegram', { chatId: '1', chatTitle: 'x' }],
    ['DELETE', '/api/alerts/telegram'],
    ['POST', '/api/alerts/test-all'],
    ['POST', '/api/agents/setting', { enabled: false }],
    ['DELETE', `/api/members/${memberId}`],
  ];

  it('FR-1830: with a linked admin, every admin route needs Google, or a confirmation under 30 minutes old', async () => {
    const { owner, bilalId } = await family();
    await link(owner, OMAR);
    advance(31 * MIN);
    for (const [method, path, body] of tools(bilalId)) {
      const r = await owner.req(method, path, body);
      expect([path, r.status, code(r)]).toEqual([path, 403, 'google_needed']);
      expect(r.body.error.message).toBe('Sign in with Google to use admin tools.');
    }
    expect((await roundTrip(owner, OMAR)).result).toBe('confirmed');
    advance(29 * MIN);
    expect((await owner.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
    advance(2 * MIN);
    expect(code(await owner.req('POST', '/api/circle/invite/rotate'))).toBe('google_needed');
    // A session started with Google does not run out.
    const p = phone('203.0.113.8');
    await roundTrip(p, OMAR);
    advance(DAY);
    for (const [method, path, body] of tools(bilalId))
      expect([path, code(await p.req(method, path, body))]).not.toEqual([path, 'google_needed']);
  });

  it('FR-1835: a new PIN and a new invite link are admin tools: Google, once an admin is linked', async () => {
    const { owner, bilal, token } = await family();
    await link(owner, OMAR);
    advance(31 * MIN);
    for (const [path, body] of [
      ['/api/circle/pin', { newPin: '135790' }],
      ['/api/circle/invite/rotate', undefined],
    ] as const) {
      expect([path, code(await owner.req('POST', path, body))]).toEqual([path, 'google_needed']);
      expect([path, code(await bilal.req('POST', path, body))]).toEqual([path, 'not_admin']);
    }
    // Refused, so the old PIN still opens the door.
    expect((await enterPin(phone('203.0.113.30'), token, PIN)).status).toBe(200);
    expect((await roundTrip(owner, OMAR)).result).toBe('confirmed');
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    expect((await owner.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
  });

  it('FR-1836 (D-044): a new PIN signs out every other phone, however it signed in, and is never returned', async () => {
    const { owner, bilal, token } = await family();
    await link(owner, OMAR);
    const tablet = phone('203.0.113.31'); // the admin's second phone, signed in with Google
    expect((await roundTrip(tablet, OMAR)).result).toBe('in');
    for (const p of [owner, bilal, tablet])
      expect((await p.req('GET', '/api/me')).status).toBe(200);

    const made = await owner.req('POST', '/api/circle/pin', { newPin: '135790' });
    expect(made.status).toBe(200);
    expect(JSON.stringify(made.body)).not.toContain('135790');
    expect((await owner.req('GET', '/api/me')).status).toBe(200); // the phone it was made on
    for (const p of [bilal, tablet])
      expect(code(await p.req('GET', '/api/today'))).toBe('not_signed_in');

    // Kept as a hash only: no table and no answer holds the PIN.
    const tables = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations'",
    ).all<{ name: string }>();
    for (const { name } of tables.results) {
      const rows = await env.DB.prepare(`SELECT * FROM ${name}`).all();
      expect([name, JSON.stringify(rows.results).includes('135790')]).toEqual([name, false]);
    }
    for (const path of ['/api/me', '/api/circle/invite', '/api/members'])
      expect(JSON.stringify((await owner.req('GET', path)).body)).not.toContain('135790');
    expect((await enterPin(bilal, token, PIN)).status).toBe(401);
    expect((await enterPin(bilal, token, '135790')).status).toBe(200);
  });

  it('FR-1830: only the member’s own Google account confirms', async () => {
    const { owner, bilal } = await family();
    await link(owner, OMAR);
    await link(bilal, BILAL);
    advance(31 * MIN);
    expect((await roundTrip(owner, BILAL)).result).toBe('other');
    expect((await roundTrip(owner, { sub: 'nobody' })).result).toBe('other');
    expect(code(await owner.req('POST', '/api/circle/invite/rotate'))).toBe('google_needed');
    expect((await me(owner)).member.name).toBe('Omar');
  });

  it('FR-1831: with no linked admin, admin routes work on a PIN session', async () => {
    const { owner, bilalId } = await family();
    advance(31 * MIN);
    for (const [method, path, body] of tools(bilalId))
      expect([path, code(await owner.req(method, path, body))]).not.toEqual([
        path,
        'google_needed',
      ]);
  });

  it('FR-1832: a new admin is refused until they link', async () => {
    const { owner, bilal, bilalId } = await family();
    await link(owner, OMAR);
    await owner.req('PATCH', `/api/members/${bilalId}`, { isAdmin: true });
    expect((await me(bilal)).google).toEqual({ email: null, linkedAdmins: 1 });
    expect(code(await bilal.req('POST', '/api/circle/invite/rotate'))).toBe('google_needed');
    expect((await link(bilal, BILAL)).status).toBe(200);
    expect((await bilal.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
    expect((await me(bilal)).google.linkedAdmins).toBe(2);
  });

  it('FR-1833: the last linked admin cannot be removed, demoted or leave', async () => {
    const { owner, ownerId, bilal, bilalId } = await family();
    // Alone, it is still "at least one admin", as before.
    await link(owner, OMAR);
    expect(code(await owner.req('POST', '/api/members/leave'))).toBe('last_admin');
    await owner.req('PATCH', `/api/members/${bilalId}`, { isAdmin: true });
    for (const [method, path, body] of [
      ['PATCH', `/api/members/${ownerId}`, { isAdmin: false }],
      ['DELETE', `/api/members/${ownerId}`],
      ['POST', '/api/members/leave'],
    ] as const)
      expect([path, code(await owner.req(method, path, body))]).toEqual([
        path,
        'last_google_admin',
      ]);
    expect((await me(owner)).member.isAdmin).toBe(true);
    // Once Bilal is linked too, Omar can go.
    await link(bilal, BILAL);
    expect((await bilal.req('PATCH', `/api/members/${ownerId}`, { isAdmin: false })).status).toBe(
      200,
    );
  });

  it('FR-1834: care needs no Google from anyone, and an admin still sees who waits', async () => {
    const { owner, token, ownerId } = await family();
    await link(owner, OMAR);
    advance(31 * MIN);
    const made = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Aspirin',
      doseText: '1 tablet',
      times: ['16:00'],
    });
    expect(made.status).toBe(201);
    advance(60 * MIN);
    const { doses } = (await owner.req('GET', '/api/today')).body;
    const dose = doses.find((d: { name: string }) => d.name === 'Aspirin');
    const given = await owner.req('POST', '/api/doses', {
      itemId: dose.itemId,
      at: dose.at,
      status: 'given',
    });
    expect(given.status).toBe(201);
    for (const path of [
      '/api/schedule',
      '/api/history',
      '/api/trends',
      '/api/report?from=2026-12-23&to=2026-12-23',
      '/api/export?from=2026-12-23&to=2026-12-23',
      '/api/emergency',
      '/api/alerts/settings',
      '/api/members',
      '/api/circle/invite',
      '/api/members/requests',
    ])
      expect([path, code(await owner.req('GET', path))]).toEqual([path, undefined]);
    void token;
    void ownerId;
  });

  it('FR-1840: the setup code lets an admin back in until an admin links, then not', async () => {
    const { owner, ownerId, token } = await family();
    const recover = async (ip: string) => {
      const p = phone(ip);
      const pin = await enterPin(p, token);
      const r = await p.req('POST', '/api/invite/owner', {
        token,
        joinTicket: pin.body.joinTicket,
        memberId: ownerId,
        setupCode: SETUP.setupCode,
      });
      return { pin, r };
    };
    const before = await recover('203.0.113.8');
    expect(before.r.status).toBe(201);
    expect(before.pin.body).not.toHaveProperty('googleInstead');
    await link(owner, OMAR);
    const after = await recover('203.0.113.9');
    expect(after.pin.body.googleInstead).toBe(true);
    expect(after.r.status).toBe(403);
    expect(after.r.body.error.message).toBe('Sign in with Google instead.');
  });

  it('FR-1841: the README command puts the circle back to no linked admin', async () => {
    const { owner } = await family();
    await link(owner, OMAR);
    const p = phone('203.0.113.8');
    await roundTrip(p, OMAR);
    advance(31 * MIN);
    expect(code(await owner.req('POST', '/api/circle/invite/rotate'))).toBe('google_needed');
    const sql = README.match(/execute dads-care-chart --remote --command "([^"]+)"/)![1]!;
    for (const one of sql.split(';').filter((s) => s.trim())) await env.DB.prepare(one).run();
    expect((await me(owner)).google).toEqual({ email: null, linkedAdmins: 0 });
    expect((await owner.req('POST', '/api/circle/invite/rotate')).status).toBe(200);
    const left = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM session WHERE auth_method = 'google' OR google_confirmed_at IS NOT NULL",
    ).first<number>('n');
    expect(left).toBe(0);
  });
});

describe('018 data', () => {
  it('NFR-1805: the migration only adds; rows from before are as they were', async () => {
    await reset();
    const last = env.TEST_MIGRATIONS.findIndex((m) => m.name.startsWith('0023_google'));
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS.slice(0, last));
    const t = T0.toISOString();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO circle (id, recipient_name, time_zone, pin_hash, pin_salt, invite_token, created_at) VALUES ('c', 'Dad', 'UTC', 'h', 's', 't', ?)",
      ).bind(t),
      env.DB.prepare(
        "INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at) VALUES ('m', 'c', 'Omar', 'omar', 1, ?)",
      ).bind(t),
      env.DB.prepare(
        "INSERT INTO session (id_hash, member_id, created_at, last_used_at) VALUES ('x', 'm', ?, ?)",
      ).bind(t, t),
    ]);
    const read = async (table: string) =>
      (await env.DB.prepare(`SELECT * FROM ${table}`).first<Record<string, unknown>>())!;
    const [member, session] = [await read('member'), await read('session')];
    await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
    expect(await read('member')).toEqual({ ...member, user_id: null });
    expect(await read('session')).toEqual({
      ...session,
      auth_method: 'pin',
      google_confirmed_at: null,
    });
  });
});
