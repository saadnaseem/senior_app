// 016 TG-1600, NFR-1601, FR-1663: with two families, nothing of one reaches the other, on every
// route. Known gaps are marked in tests/support/isolation-matrix.ts with the reason; a gap that
// closes fails here too, so its mark is taken away.
import { env, runInDurableObject } from 'cloudflare:test';
import { Hono } from 'hono';
import { generateSignedCookie } from 'hono/cookie';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { app } from '../../src/worker';
import { sweep } from '../../src/worker/lib/alerts';
import { hubFor } from '../../src/worker/lib/hub';
import { sendSummary } from '../../src/worker/lib/summary';
import { mcpHandler } from '../../src/worker/mcp/server';
import { inCircle } from '../support/circle-object';
import { MATRIX, MIDDLEWARE, REASONS, type Call, type Probe } from '../support/isolation-matrix';
import {
  CirclePhone,
  NOW,
  madeUp,
  rowsOf,
  twoCircles,
  type Family,
  type Mode,
} from '../support/two-circles';

const MODES: Mode[] = ['own', 'shared'];

beforeEach(() => {
  // The app's own log lines, some of them from sweeps made to fail.
  for (const level of ['log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  return () => vi.restoreAllMocks();
});

/** Routes that no entry covers, and entries whose route is gone. */
function uncovered(routes: { method: string; path: string }[]) {
  const all = new Set(routes.map((r) => `${r.method} ${r.path}`));
  return {
    missing: [...all].filter((r) => !MIDDLEWARE.has(r) && !(r in MATRIX)),
    stale: [...Object.keys(MATRIX), ...MIDDLEWARE].filter((r) => !all.has(r)),
  };
}

describe('NFR-1601 the route walker', () => {
  it('NFR-1601: every route has an entry in the isolation matrix', () => {
    expect(
      uncovered(app.routes),
      'add the route to tests/support/isolation-matrix.ts: how one family would try the other’s ids',
    ).toEqual({ missing: [], stale: [] });
  });

  it('CK-1663: a new route, or one for every method, is reported until it has an entry', () => {
    const more = new Hono()
      .get('/api/new/:id', (c) => c.text(''))
      .all('/api/anything/*', (c) => c.text(''));
    expect(uncovered(more.routes).missing).toEqual(['GET /api/new/:id', 'ALL /api/anything/*']);
  });
});

/** The OAuth library, as far as the connect page needs it. */
const oauth = {
  parseAuthRequest: async () => ({}),
  describeConsent: async () => ({ clientName: 'Assistant', redirectHost: 'assistant.example' }),
  beginConsent: async () => ({ handle: 'h', headers: new Headers() }),
  approveConsent: async () => ({ request: { clientId: 'c' }, headers: new Headers() }),
  lookupClient: async () => ({ clientName: 'Assistant' }),
  completeAuthorization: async () => ({ redirectTo: 'https://assistant.example/' }),
} as unknown as NonNullable<typeof env.OAUTH_PROVIDER>;

/** Speak's company (017): it finds no reading. */
const SPEECH = {
  AI: { run: async () => ({ response: { readings: [], notSaved: ['x'] } }) } as unknown as Ai,
};
const GOOGLE = { GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-google-secret' };

const phoneOf = (f: Family, p: Probe): CirclePhone => {
  if (p.as !== 'spare') return f[p.as ?? 'owner'];
  const phone = f.spares.shift();
  if (!phone) throw new Error('no spare phone left');
  return phone;
};

async function call(phone: CirclePhone, c: Call, p: Probe) {
  phone.extra = {
    ...(p.oauth && { OAUTH_PROVIDER: oauth }),
    ...(p.google && GOOGLE),
    ...(p.speech && SPEECH),
    ...(p.companion && { GEMINI_API_KEY: 'test-key' }),
  };
  if (c.form) return phone.form(c.path, c.form);
  return phone.req(c.method, c.path, c.body, c.headers);
}

/** Tries one route as `me`, and says what of `other` it showed, changed or messaged. */
async function tryRoute(p: Probe, me: Family, other: Family, sent: string[]): Promise<string[]> {
  const found = new Set<string>();
  const theirs = async (what: string, c: Call) => {
    const before = await rowsOf(other);
    sent.length = 0;
    const r = await call(phoneOf(me, p), c, p);
    // An id the request itself named may come back in the answer.
    const asked = JSON.stringify(c);
    const secrets = other.secrets.filter((s) => !asked.includes(s));
    if (secrets.some((s) => r.text.includes(s))) found.add(`${what}: shows the other family`);
    if (JSON.stringify(await rowsOf(other)) !== JSON.stringify(before))
      found.add(`${what}: changes the other family's rows`);
    if (sent.some((s) => other.secrets.some((x) => s.includes(x))))
      found.add(`${what}: messages the other family`);
    return r;
  };
  if (!p.plain) {
    const nobody = madeUp(other.refs);
    const none = await theirs('made-up ids', p.send(nobody, me));
    const foreign = await theirs('their ids', p.send(other.refs, me));
    // FR-1611: the other family's id answers exactly as one that does not exist.
    const same = (text: string) => text.replace(/nonce(-|=")[\w-]+/g, ''); // new on every page
    if (none.status !== foreign.status || same(none.text) !== same(foreign.text))
      found.add(`their ids: answers ${foreign.status}, made-up ones ${none.status}`);
  }
  const mine = await theirs('own ids', p.send(me.refs, me));
  if (p.answers ? mine.status !== p.answers : mine.status >= 300)
    found.add(`own ids: answers ${mine.status}`);
  return [...found];
}

// About 60 routes in one test: more than the usual 5 seconds on a busy computer.
describe.each(MODES)('NFR-1601 every route, databases: %s', { timeout: 60_000 }, (mode) => {
  it.each(['a', 'b'] as const)('NFR-1601: as family %s with the other one’s ids', async (who) => {
    const w = await twoCircles(mode);
    const [me, other] = who === 'a' ? [w.a, w.b] : [w.b, w.a];
    const found: Record<string, string[]> = {};
    for (const [route, p] of Object.entries(MATRIX)) {
      const r = await tryRoute(p, me, other, w.sent);
      if (r.length) found[route] = r;
    }
    const gaps = Object.entries(MATRIX).flatMap(([route, p]) => {
      const why = mode === 'own' ? p.own : p.shared?.[who];
      return why ? [[route, REASONS[why]] as const] : [];
    });
    const known = new Set(gaps.map(([route]) => route));
    expect(
      Object.fromEntries(Object.entries(found).filter(([r]) => !known.has(r))),
      'a route reaches the other family',
    ).toEqual({});
    expect(
      gaps.filter(([route]) => !found[route]),
      'this gap is closed: remove its mark from the isolation matrix',
    ).toEqual([]);
  });
});

describe('CK-1662 one family’s sign-in at the other’s database', { timeout: 60_000 }, () => {
  it('FR-1662: every signed-in route refuses it and changes nothing', async () => {
    const { a, b } = await twoCircles('own');
    const before = await rowsOf(b);
    for (const [route, p] of Object.entries(MATRIX)) {
      if (p.open) continue;
      const phone = (p.as === 'spare' ? a.spares[0]! : a[p.as ?? 'owner']).copy(b.where);
      const r = await call(phone, p.send(b.refs, a), p);
      expect([route, r.status]).toEqual([route, 401]);
      expect(b.secrets.filter((s) => r.text.includes(s))).toEqual([]);
    }
    expect(await rowsOf(b)).toEqual(before);
  });

  it('FR-1662: an invite link and a join ticket open only their own family', async () => {
    const { a, b } = await twoCircles('own');
    const lost = a.visitor.copy(b.where);
    const look = await lost.req('POST', '/api/invite/lookup', { token: a.token });
    expect(look.body.error.code).toBe('invite_invalid');
    const join = await b.visitor.req('POST', '/api/invite/join', {
      token: b.token,
      joinTicket: a.ticket,
      newName: 'Someone',
    });
    expect(join.body.error.code).toBe('ticket_expired');
  });
});

/** Runs `fn` where this family's data is. */
const at = <T>(f: Family, fn: (e: typeof env) => Promise<T>): Promise<T> =>
  f.where === null ? fn(env) : inCircle(f.where, (db) => fn({ ...env, DB: db }));

/** The families a run reached, by the group it wrote to and by the names in the words. */
const reached = (sent: string[], a: Family, b: Family) =>
  [a, b].map((f) => ({
    group: sent.filter((s) => s.includes(f.refs.chatId)).length > 0,
    mixed: sent.some(
      (s) => s.includes(f.refs.chatId) && [a, b].some((x) => x !== f && s.includes(x.mark)),
    ),
  }));

describe.each(MODES)('NFR-1601 beyond the routes, databases: %s', (mode) => {
  const own = mode === 'own';
  const both = [
    { group: true, mixed: false },
    // Known gap in a shared database (firstCircle): only the first family is ever reminded.
    { group: own, mixed: false },
  ];

  it('FR-1630: the sweep reminds each family about its own doses only', async () => {
    const { a, b, sent } = await twoCircles(mode);
    for (const f of [a, b]) await at(f, (e) => sweep(e, NOW));
    expect(sent.length).toBeGreaterThan(0);
    expect(reached(sent, a, b)).toEqual(both);
  });

  it('FR-1630: the evening summary goes to each family’s own group', async () => {
    const { a, b, sent, to } = await twoCircles(mode);
    to(Date.parse('2026-12-06T17:10:00Z')); // 21:10 in Dubai, 22:10 in Karachi
    await at(b, (e) => sendSummary(e));
    to(Date.parse('2026-12-07T16:10:00Z')); // 21:10 in Karachi
    await at(a, (e) => sendSummary(e));
    expect(reached(sent, a, b)).toEqual(both);
  });

  it('FR-1621: wrong PINs in one family do not pause joining the other', async () => {
    const { a, b } = await twoCircles(mode);
    const NET = '192.0.2.7'; // one network, such as a clinic's Wi-Fi
    for (let i = 0; i < 21; i++)
      await new CirclePhone(NET, a.where).req('POST', '/api/invite/pin', {
        token: a.token,
        pin: '000000',
      });
    const r = await new CirclePhone(NET, b.where).req('POST', '/api/invite/pin', {
      token: b.token,
      pin: '482915',
    });
    // Known gap in a shared database: the per-network counter has no circle in its key (TG-1604).
    expect(r.status).toBe(own ? 200 : 429);
  });

  it('FR-1610: a request for one family reads nothing of the other seen just before', async () => {
    const { a, b } = await twoCircles(mode);
    // NFR-208 keeps the last circle in memory, shared by all circles on one machine (FR-1623).
    await a.owner.req('GET', '/api/today');
    const r = await b.owner.req('GET', '/api/today');
    const shown = a.secrets.filter((s) => r.text.includes(s));
    if (own) expect(shown).toEqual([]);
    else expect(shown.length).toBeGreaterThan(0); // known gap: firstCircle
  });

  it('FR-208: live updates: each family’s phones are on their own hub', async () => {
    const { a, b } = await twoCircles(mode);
    const open = (id: string) =>
      runInDurableObject(hubFor(env, id), (_h, s) => s.getWebSockets().length);
    const r = await at(b, async (e) => {
      const res = await app.request(
        'https://care.test/api/live',
        {
          headers: {
            Upgrade: 'websocket',
            Cookie: [...b.owner.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
          },
        },
        e,
      );
      res.webSocket?.accept();
      return res.status;
    });
    expect(r).toBe(101);
    // Known gap in a shared database (firstCircle): B's phone listens to A's chart.
    expect([await open(a.circleId), await open(b.circleId)]).toEqual(own ? [0, 1] : [1, 0]);
  });
});

describe.each(MODES)(
  'NFR-1601 a Google account linked in the other family, databases: %s',
  (mode) => {
    const own = mode === 'own';
    const account = { sub: 'sub-of-b', email: 'b@example.test', name: 'B' };

    /** B's member has linked the account, and `phone` has just come back from Google with it. */
    async function linkedAtB(phone: (a: Family) => CirclePhone) {
      const { a, b } = await twoCircles(mode);
      await at(b, (e) =>
        e.DB.batch([
          e.DB.prepare(
            `INSERT INTO app_user (id, google_sub, email, display_name, created_at, last_sign_in_at)
           VALUES ('user-of-b', ?, ?, ?, '2026-12-06T02:00:00Z', '2026-12-06T02:00:00Z')`,
          ).bind(account.sub, account.email, account.name),
          e.DB.prepare("UPDATE member SET user_id = 'user-of-b' WHERE id = ?").bind(b.ownerId),
        ]),
      );
      const p = phone(a);
      p.extra = GOOGLE;
      const value = JSON.stringify({ ...account, at: NOW });
      const cookie = await generateSignedCookie('__Host-cc_gv', value, env.SESSION_SECRET, {
        path: '/',
        secure: true,
      });
      p.cookies.set('__Host-cc_gv', cookie.split(';')[0]!.slice('__Host-cc_gv='.length));
      return { b, p, before: await rowsOf(b) };
    }

    it('FR-1662: linking it here says and changes nothing there', async () => {
      const { b, p, before } = await linkedAtB((a) => a.owner);
      const r = await p.req('POST', '/api/google/link');
      const shown = b.secrets.filter((s) => r.text.includes(s));
      // Known gap in a shared database: refused as "already linked to" the other family's member, by
      // name. FR-1612 lets one account be linked in several families.
      expect(r.status).toBe(own ? 200 : 409);
      if (own) expect(shown).toEqual([]);
      else expect(shown.length).toBeGreaterThan(0);
      expect(await rowsOf(b)).toEqual(before);
    });

    it('FR-1662: it signs nobody in where it is not linked', async () => {
      const { b, p, before } = await linkedAtB((a) => a.visitor);
      const r = await p.req('GET', '/api/google/finish');
      // Known gap in a shared database: it finds the member it is linked to in the other family.
      expect(r.headers.get('Location')).toBe(own ? '/google?r=not_linked' : '/google?r=in');
      expect((await p.req('GET', '/api/me')).status).toBe(own ? 401 : 200);
      if (own) expect(await rowsOf(b)).toEqual(before);
    });
  },
);

describe('FR-1665 one family’s sweep fails', () => {
  it('CK-1665: the other’s reminder still goes on time', async () => {
    const { a, b, sent } = await twoCircles('own');
    await inCircle(a.where!, (db) => db.prepare('ALTER TABLE alert_sent RENAME TO gone').run());
    const runs = await Promise.allSettled([a, b].map((f) => at(f, (e) => sweep(e, NOW))));
    expect(runs.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
    expect(reached(sent, a, b)[1]).toEqual({ group: true, mixed: false });
  });
});

/** NFR-1601: "every assistant tool": a new tool fails until it is tried here. */
const TOOLS: Record<string, (entry: string) => Record<string, unknown>> = {
  get_day: () => ({ date: '2026-12-06' }),
  log_reading: () => ({ kind: 'urine', ml: 120 }),
  // `entry` is what log_reading just made.
  undo_entry: (entry) => ({ entry }),
};

describe.each(MODES)('NFR-1601 assistant connections, databases: %s', (mode) => {
  type Props = { connectionId: string; memberId: string; circleId: string };
  const propsOf = (f: Family): Props => ({
    connectionId: f.refs.connectionId,
    memberId: f.ownerId,
    circleId: f.circleId,
  });
  const rpc = (where: Family, props: Props, method: string, params: unknown = {}) =>
    at(where, async (e) => {
      const ctx = { props, waitUntil: () => {}, passThroughOnException: () => {} };
      const res = await mcpHandler.fetch(
        new Request('https://care.test/mcp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        }),
        e,
        ctx as unknown as ExecutionContext,
      );
      return { status: res.status, text: await res.text() };
    });

  it('FR-1624: every tool answers from its own family only', async () => {
    const { a, b } = await twoCircles(mode);
    for (const [me, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const list = await rpc(me, propsOf(me), 'tools/list');
      const names = (JSON.parse(list.text).result.tools as { name: string }[]).map((t) => t.name);
      expect(names.sort(), 'try the new tool in TOOLS').toEqual(Object.keys(TOOLS).sort());
      let entry = '';
      for (const [name, args] of Object.entries(TOOLS)) {
        const r = await rpc(me, propsOf(me), 'tools/call', { name, arguments: args(entry) });
        expect(r.status).toBe(200);
        expect(r.text).toContain(me.mark);
        const result = JSON.parse(r.text).result;
        expect(result.isError, name).toBeUndefined();
        entry = result.structuredContent.entry ?? entry;
        for (const text of [list.text, r.text])
          expect(other.secrets.filter((s) => text.includes(s))).toEqual([]);
      }
      // 014 FR-1417: the other family's entry is not this assistant's to undo, or to learn of.
      const before = await rowsOf(other);
      const no = await rpc(me, propsOf(me), 'tools/call', {
        name: 'undo_entry',
        arguments: { entry: other.refs.editEntry },
      });
      expect(JSON.parse(no.text).result.structuredContent.error.code).toBe('not_allowed');
      expect(await rowsOf(other)).toEqual(before);
    }
  });

  it('FR-1662: a connection mixed with another family’s ids is refused', async () => {
    const { a, b } = await twoCircles(mode);
    const mine = propsOf(a);
    const theirs = propsOf(b);
    for (const key of ['connectionId', 'memberId', 'circleId'] as const)
      expect((await rpc(a, { ...mine, [key]: theirs[key] }, 'tools/list')).status, key).toBe(401);
    if (mode === 'own') expect((await rpc(b, mine, 'tools/list')).status).toBe(401);
  });

  // When TG-1604 names the server after its own circle, this expects `a.recipient` in the name.
  it('FR-1624 known gap: every family’s assistant is told the server is "Dad\'s care chart"', async () => {
    const { a } = await twoCircles(mode);
    const r = await rpc(a, propsOf(a), 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 't', version: '1' },
    });
    expect(JSON.parse(r.text).result.serverInfo.name).toBe("Dad's care chart");
  });
});
