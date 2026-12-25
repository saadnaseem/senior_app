// 014 TG-1409 (IMP-281, IMP-282): the switch, Disconnect, limits and the connect page, driven the
// way an assistant drives them: through the Worker's own fetch, OAuth library included.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../src/worker';
import { setClock } from '../../src/worker/lib/clock';
import { MIN, Phone, joinAs, setupCircle } from './helpers';

const ORIGIN = 'https://care.test';
const CALLBACK = 'https://assistant.example/callback';
const OFF = 'AI assistants are turned off for this family.';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function go(path: string, init: RequestInit = {}, bindings: typeof env = env) {
  const ctx = createExecutionContext();
  // A copy: the library writes OAUTH_PROVIDER onto the bindings it is given.
  const res = await worker.fetch(
    new Request(`${ORIGIN}${path}`, { redirect: 'manual', ...init }),
    { ...bindings },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return res;
}

const cookieOf = (p: Phone) => [...p.cookies].map(([k, v]) => `${k}=${v}`).join('; ');

/** /api/agents as this phone, through the Worker's fetch. */
async function agentsApi(p: Phone, method = 'GET', path = '', body?: unknown) {
  const res = await go(`/api/agents${path}`, {
    method,
    headers: { Cookie: cookieOf(p), 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  return { status: res.status, body: (await res.json()) as Json };
}
const turn = (p: Phone, enabled: boolean) => agentsApi(p, 'POST', '/setting', { enabled });

const register = (ip = '198.51.100.7', name = 'Claude') =>
  go('/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: [CALLBACK],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  });

const VERIFIER = 'a-code-verifier-that-is-long-enough-for-pkce-0123456789';
async function authorizePath(clientId: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VERIFIER));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `/oauth/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: CALLBACK,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    scope: 'log',
    state: 'xyz',
  })}`;
}

const hidden = (html: string, name: string) =>
  new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1] ?? '';

/** Open the connect page as this phone; `press` sends the form. */
async function openConsent(p: Phone, clientId: string) {
  const path = await authorizePath(clientId);
  const res = await go(path, { headers: { Cookie: cookieOf(p) } });
  const html = await res.text();
  const bound = res.headers.getSetCookie().map((c) => c.split(';')[0]!);
  const press = (decision: 'approve' | 'deny', as: Phone = p) =>
    go('/oauth/authorize', {
      method: 'POST',
      headers: {
        Cookie: [cookieOf(as), ...bound].join('; '),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        handle: hidden(html, 'handle'),
        as: hidden(html, 'as'),
        decision,
      }).toString(),
    });
  return { res, html, press };
}

const token = (body: Record<string, string>) =>
  go('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });

interface Assistant {
  clientId: string;
  access: string;
  refresh: string;
}

/** Register, Allow, exchange the code: a connected assistant. */
async function connectAs(p: Phone, clientId?: string): Promise<Assistant> {
  const id = clientId ?? ((await (await register()).json()) as Json).client_id;
  const { press } = await openConsent(p, id);
  const back = await press('approve');
  expect(back.status).toBe(302);
  const code = new URL(back.headers.get('Location')!).searchParams.get('code')!;
  const res = await token({
    grant_type: 'authorization_code',
    code,
    client_id: id,
    redirect_uri: CALLBACK,
    code_verifier: VERIFIER,
  });
  expect(res.status).toBe(200);
  const t = (await res.json()) as Json;
  return { clientId: id, access: t.access_token, refresh: t.refresh_token };
}

const refresh = (a: Assistant) =>
  token({ grant_type: 'refresh_token', refresh_token: a.refresh, client_id: a.clientId });

async function rpc(access: string, method: string, params: unknown = {}, bindings = env) {
  const res = await go(
    '/mcp',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${access}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    },
    bindings,
  );
  return { status: res.status, headers: res.headers, body: (await res.json()) as Json };
}
const getDay = (a: Assistant, args: Record<string, unknown> = {}) =>
  rpc(a.access, 'tools/call', { name: 'get_day', arguments: args });

/** A family with assistants on, its admin's phone and one member's. */
async function family() {
  const { owner, token: invite, ownerId } = await setupCircle();
  const ayesha = new Phone('203.0.113.9');
  await joinAs(ayesha, invite, { newName: 'Ayesha' });
  const ayeshaId = (await ayesha.req('GET', '/api/me')).body.member.id as string;
  expect((await turn(owner, true)).status).toBe(200);
  return { owner, ownerId, ayesha, ayeshaId };
}

const kvKeys = async (prefix: string) =>
  (await env.OAUTH_KV!.list({ prefix })).keys.map((k) => k.name);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('CK-1401 the switch', () => {
  it('FR-1401: off by default; only an admin can change it', async () => {
    const { owner, token: invite } = await setupCircle();
    const ayesha = new Phone('203.0.113.9');
    await joinAs(ayesha, invite, { newName: 'Ayesha' });
    expect((await agentsApi(owner)).body).toEqual({ enabled: false, connections: [] });
    const no = await turn(ayesha, true);
    expect([no.status, no.body.error.code]).toEqual([403, 'not_admin']);
    expect((await agentsApi(ayesha)).body.enabled).toBe(false);
    expect((await turn(owner, true)).body).toEqual({ enabled: true });
    expect((await agentsApi(ayesha)).body.enabled).toBe(true);
    expect((await agentsApi(owner, 'POST', '/setting', { enabled: 'yes' })).status).toBe(400);
    expect((await go('/api/agents')).status).toBe(401);
  });

  it('FR-1401: /mcp refuses while the setting is off, and works again when it is back on', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    expect((await getDay(a)).body.result.isError).toBeUndefined();
    await turn(owner, false);
    for (const method of ['initialize', 'tools/list', 'tools/call']) {
      const r = await rpc(a.access, method, { name: 'get_day', arguments: {} });
      expect([r.status, r.body.error]).toEqual([403, { code: 'agents_off', message: OFF }]);
    }
    await turn(owner, true);
    expect((await getDay(a)).status).toBe(200);
  });

  it('FR-1401: the connect page says it is off, when it opens and when Allow is pressed', async () => {
    const { owner } = await family();
    const { client_id } = (await (await register()).json()) as Json;
    const open = await openConsent(owner, client_id);
    await turn(owner, false);
    const late = await open.press('approve');
    expect([late.status, (await late.text()).includes(OFF)]).toEqual([403, true]);
    const shut = await openConsent(owner, client_id);
    expect([shut.res.status, shut.html.includes(OFF)]).toEqual([403, true]);
    expect(shut.html).not.toContain('Allow');
    expect((await agentsApi(owner)).body.connections).toEqual([]);
    expect(await kvKeys('grant:')).toEqual([]);
  });
});

describe('CK-1402 connecting', () => {
  it('FR-1402: an MCP SDK client lists the tools and reads the day', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${a.access}` } },
        fetch: (url, init) => go(new URL(String(url)).pathname, init),
      }),
    );
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(['get_day']);
    const day = await client.callTool({ name: 'get_day', arguments: {} });
    expect(day.structuredContent).toMatchObject({ recipient: 'Dad', timeZone: 'Asia/Karachi' });
    await client.close();
  });

  it('FR-1402: the 6th registration from one address in 10 minutes is refused', async () => {
    await family();
    for (let i = 0; i < 5; i++) expect((await register()).status).toBe(201);
    const before = await kvKeys('client:');
    const no = await register();
    expect(no.status).toBe(429);
    expect(Number(no.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(Number(no.headers.get('Retry-After'))).toBeLessThanOrEqual(600);
    expect(await kvKeys('client:')).toEqual(before);
    // Another address is not held up, and this one can try again later.
    expect((await register('198.51.100.8')).status).toBe(201);
    setClock(() => new Date(Date.now() + 11 * MIN));
    expect((await register()).status).toBe(201);
  });

  it('FR-1402: one IPv6 network counts as one address; a preflight does not count', async () => {
    await family();
    for (let i = 0; i < 8; i++) await go('/oauth/register', { method: 'OPTIONS' });
    for (let i = 1; i <= 5; i++) expect((await register(`2001:db8:1:2::${i}`)).status).toBe(201);
    expect((await register('2001:db8:1:2::9')).status).toBe(429);
  });

  it('FR-1402: the 51st registration in a day is refused, wherever it comes from', async () => {
    await family();
    for (let i = 0; i < 50; i++) expect((await register(`198.51.100.${i}`)).status).toBe(201);
    expect((await register('198.51.100.200')).status).toBe(429);
  });

  it('FR-1402: no token, or a wrong one, gets 401 with the way to sign in', async () => {
    await family();
    const none = await go('/mcp', { method: 'POST' });
    expect(none.status).toBe(401);
    expect(none.headers.get('WWW-Authenticate')).toContain('/.well-known/oauth-protected-resource');
    expect((await rpc('a:b:c', 'tools/list').catch(() => ({ status: 401 }))).status).toBe(401);
  });
});

describe('CK-1403 the connect page', () => {
  it('FR-1403: Allow names the member; no script, no framing, its own style only', async () => {
    const { ayesha } = await family();
    const reg = (await (await register('198.51.100.7', '<b>Evil</b>')).json()) as Json;
    const { res, html } = await openConsent(ayesha, reg.client_id);
    expect(res.status).toBe(200);
    expect(html).not.toContain('<b>Evil</b>');
    expect(html).toContain('as Ayesha?');
    const csp = res.headers.get('Content-Security-Policy')!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toMatch(/unsafe|script-src/);
    const nonce = /style-src 'nonce-([^']+)'/.exec(csp)![1];
    expect(html).toContain(`<style nonce="${nonce}">`);
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    // Cancel comes first (001 FR-270).
    expect(html.indexOf('>Cancel<')).toBeLessThan(html.indexOf('>Allow<'));
  });

  it('FR-1403: a browser that is not signed in is asked to sign in, and the page has the policy', async () => {
    await family();
    const { client_id } = (await (await register()).json()) as Json;
    const { res, html } = await openConsent(new Phone(), client_id);
    expect(html).toContain('Sign in to the care chart first');
    expect(res.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
  });

  it('FR-1403: Cancel connects nothing', async () => {
    const { owner } = await family();
    const { client_id } = (await (await register()).json()) as Json;
    const { press } = await openConsent(owner, client_id);
    const back = await press('deny');
    expect(new URL(back.headers.get('Location')!).searchParams.get('error')).toBe('access_denied');
    expect((await agentsApi(owner)).body.connections).toEqual([]);
  });

  it('FR-1403: signed in as someone else by the time of Allow, nothing is connected', async () => {
    const { owner, ayesha } = await family();
    const { client_id } = (await (await register()).json()) as Json;
    const { press } = await openConsent(owner, client_id);
    const no = await press('approve', ayesha);
    expect(no.status).toBe(409);
    expect((await agentsApi(owner)).body.connections).toEqual([]);
  });

  it('FR-1403: a form with a made-up handle connects nothing', async () => {
    const { owner, ownerId } = await family();
    const res = await go('/oauth/authorize', {
      method: 'POST',
      headers: {
        Cookie: cookieOf(owner),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: `handle=nope&decision=approve&as=${ownerId}`,
    });
    expect(res.status).toBe(400);
    expect((await agentsApi(owner)).body.connections).toEqual([]);
  });

  it('FR-1403 (IMP-350): a body that is not a form is a bad request, never a server fault', async () => {
    await family();
    for (const [type, body] of [
      ['application/json', '{"decision":"approve"}'],
      ['text/plain', 'decision=approve'],
      ['multipart/form-data; boundary=x', 'not a form'],
    ] as const) {
      const res = await go('/oauth/authorize', {
        method: 'POST',
        headers: { 'Content-Type': type },
        body,
      });
      expect(res.status, type).toBe(400);
      expect(await res.text(), type).toContain('Could not connect');
    }
  });
});

describe('CK-1404 tokens', () => {
  it('FR-1404: 1 hour for access, 90 days for the first refresh token; NFR-1402: stored hashed', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const page = await env.OAUTH_KV!.list({ prefix: 'grant:' });
    expect(page.keys).toHaveLength(1);
    const days = (page.keys[0]!.expiration! - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThan(91);
    const tokens = await env.OAUTH_KV!.list({ prefix: 'token:' });
    const left = tokens.keys[0]!.expiration! - Date.now() / 1000;
    expect(left).toBeGreaterThan(3500);
    expect(left).toBeLessThanOrEqual(3601);
    const stored = JSON.stringify([
      page.keys,
      tokens.keys,
      await env.OAUTH_KV!.get(page.keys[0]!.name),
      await env.OAUTH_KV!.get(tokens.keys[0]!.name),
      (await env.DB.prepare('SELECT * FROM agent_connection').all()).results,
    ]);
    for (const secret of [a.access, a.refresh])
      expect(stored).not.toContain(secret.split(':').at(-1)!);
  });
});

describe('CK-1405 the list and Disconnect', () => {
  it('FR-1405: a member sees their own, an admin sees all, with when it was last used', async () => {
    const { owner, ayesha } = await family();
    await connectAs(owner);
    const a = await connectAs(ayesha);
    const mine = (await agentsApi(ayesha)).body.connections;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      clientName: 'Claude',
      memberName: 'Ayesha',
      mine: true,
      lastUsedAt: null,
    });
    expect(Object.keys(mine[0]).sort()).toEqual(
      ['clientName', 'connectedAt', 'id', 'lastUsedAt', 'memberName', 'mine'].sort(),
    );
    await getDay(a);
    const all = (await agentsApi(owner)).body.connections;
    expect(all.map((c: Json) => [c.memberName, c.mine])).toEqual([
      ['Omar', true],
      ['Ayesha', false],
    ]);
    expect(all[1].lastUsedAt).not.toBeNull();
  });

  it('FR-1405: Disconnect revokes the grant, and the next call and refresh are refused', async () => {
    const { ayesha, ayeshaId } = await family();
    const a = await connectAs(ayesha);
    const [c] = (await agentsApi(ayesha)).body.connections;
    expect(await kvKeys(`grant:${ayeshaId}:`)).toHaveLength(1);
    expect((await agentsApi(ayesha, 'DELETE', `/${c.id}`)).status).toBe(200);
    expect(await kvKeys(`grant:${ayeshaId}:`)).toEqual([]);
    expect(await kvKeys(`token:${ayeshaId}:`)).toEqual([]);
    expect((await agentsApi(ayesha)).body.connections).toEqual([]);
    const res = await go('/mcp', {
      method: 'POST',
      headers: { Authorization: `Bearer ${a.access}` },
    });
    expect(res.status).toBe(401);
    expect((await refresh(a)).status).toBe(400);
    const again = await agentsApi(ayesha, 'DELETE', `/${c.id}`);
    expect([again.status, again.body.error.code]).toEqual([404, 'agent_gone']);
  });

  it('FR-1405: cut at the next call even while the token store still has the token', async () => {
    const { owner, ownerId } = await family();
    const a = await connectAs(owner);
    await env.DB.prepare('UPDATE agent_connection SET revoked_at = ?')
      .bind(new Date().toISOString())
      .run();
    const r = await getDay(a);
    expect([r.status, r.body.error.code]).toEqual([401, 'not_signed_in']);
    expect(r.headers.get('WWW-Authenticate')).toContain('error="invalid_token"');
    expect(r.headers.get('WWW-Authenticate')).toContain(
      `${ORIGIN}/.well-known/oauth-protected-resource/mcp`,
    );
    // The refresh is refused and the grant deleted with it.
    const no = await refresh(a);
    expect([no.status, ((await no.json()) as Json).error]).toEqual([400, 'invalid_grant']);
    expect(await kvKeys(`grant:${ownerId}:`)).toEqual([]);
  });

  it("FR-1405: a member cannot disconnect another's; an admin can", async () => {
    const { owner, ayesha } = await family();
    const o = await connectAs(owner);
    const a = await connectAs(ayesha);
    const all = (await agentsApi(owner)).body.connections;
    const id = (name: string) => all.find((c: Json) => c.memberName === name).id;
    expect((await agentsApi(ayesha, 'DELETE', `/${id('Omar')}`)).status).toBe(404);
    expect((await getDay(o)).status).toBe(200);
    expect((await agentsApi(owner, 'DELETE', `/${id('Ayesha')}`)).status).toBe(200);
    expect((await rpc(a.access, 'tools/list').catch(() => ({ status: 401 }))).status).toBe(401);
    const by = await env.DB.prepare('SELECT revoked_by, member_id FROM agent_connection WHERE id=?')
      .bind(id('Ayesha'))
      .first<Json>();
    expect(by.revoked_by).not.toBe(by.member_id);
  });

  it("FR-1405: a removed member's token gets 401 on its next call, and no new token", async () => {
    const { owner, ayesha, ayeshaId } = await family();
    const a = await connectAs(ayesha);
    expect((await getDay(a)).status).toBe(200);
    expect((await owner.req('DELETE', `/api/members/${ayeshaId}`)).status).toBe(200);
    expect((await getDay(a)).status).toBe(401);
    expect((await refresh(a)).status).toBe(400);
    expect((await agentsApi(owner)).body.connections).toEqual([]);
  });

  it('FR-1405: a member who leaves takes their assistant with them', async () => {
    const { ayesha } = await family();
    const a = await connectAs(ayesha);
    expect((await ayesha.req('POST', '/api/members/leave')).status).toBe(200);
    expect((await getDay(a)).status).toBe(401);
  });

  it('FR-1405: a new family PIN ends every connection and signs the other phones out (001 FR-017)', async () => {
    const { owner, ayesha } = await family();
    const o = await connectAs(owner);
    const a = await connectAs(ayesha);
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '739104' })).status).toBe(200);
    for (const x of [o, a]) {
      expect((await getDay(x)).status).toBe(401);
      expect((await refresh(x)).status).toBe(400);
    }
    expect((await agentsApi(owner)).body.connections).toEqual([]);
    expect((await ayesha.req('GET', '/api/me')).status).toBe(401);
    // Connecting again under the new PIN works.
    expect((await getDay(await connectAs(owner))).status).toBe(200);
  });

  it('FR-1405: connecting the same client again replaces the earlier connection', async () => {
    const { owner } = await family();
    const first = await connectAs(owner);
    const second = await connectAs(owner, first.clientId);
    expect((await agentsApi(owner)).body.connections).toHaveLength(1);
    expect(
      (
        await go('/mcp', {
          method: 'POST',
          headers: { Authorization: `Bearer ${first.access}` },
        })
      ).status,
    ).toBe(401);
    expect((await getDay(second)).status).toBe(200);
  });

  it('FR-1405: a live connection keeps working after a refresh', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const r = await refresh(a);
    expect(r.status).toBe(200);
    const t = (await r.json()) as Json;
    expect((await getDay({ ...a, access: t.access_token })).status).toBe(200);
    expect((await agentsApi(owner)).body.connections).toHaveLength(1);
  });
});

describe('CK-1411 get_day', () => {
  it('FR-1411: get_day refuses 2026-02-30', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    setClock(() => new Date('2026-03-05T08:00:00Z'));
    const no = (await getDay(a, { date: '2026-02-30' })).body.result;
    expect(no.isError).toBe(true);
    expect(no.structuredContent.error.code).toBe('invalid_input');
    expect(no.content[0].text).toBe(
      'Pick a real date from 2026-02-03 to 2026-03-05 (YYYY-MM-DD, Asia/Karachi).',
    );
    for (const date of ['2026-02-02', '2026-03-06', 'yesterday', ''])
      expect((await getDay(a, { date })).body.result.isError).toBe(true);
    const ok = (await getDay(a, { date: '2026-02-03' })).body.result;
    expect(ok.isError).toBeUndefined();
    expect(ok.structuredContent).toMatchObject({ date: '2026-02-03', isToday: false });
  });

  it('FR-1411: an as-needed medicine carries its limits, last dose and next time', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const made = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Panadol',
      doseText: '500 mg',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 3 },
    });
    expect(made.status).toBe(201);
    const given = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: made.body.id,
      value: null,
    });
    expect(given.status).toBe(201);
    const r = (await getDay(a)).body.result;
    const panadol = r.structuredContent.other.find((o: Json) => o.name === 'Panadol');
    expect(panadol.asNeeded).toMatchObject({
      doseText: '500 mg',
      minHoursApart: 4,
      maxPerDay: 3,
      givenThatDay: 1,
      limitReached: false,
      lastGiven: { by: 'Omar' },
      nextAllowed: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/),
    });
    expect(r.content[0].text).toMatch(/Panadol \(as needed\): last given .* by Omar, next from /);
  });

  it('FR-1430: a failure inside a tool says server_error, and never the cause', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await env.DB.prepare('ALTER TABLE custom_entry RENAME TO custom_entry_gone').run();
    const r = (await getDay(a)).body.result;
    expect(r.isError).toBe(true);
    expect(r.structuredContent.error.code).toBe('server_error');
    expect(JSON.stringify(r)).not.toMatch(/custom_entry|SQL|D1/i);
    expect(JSON.stringify(log.mock.calls)).toContain('agent_tool_failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain(a.access);
  });
});

describe('CK-1434 the rate limit', () => {
  it('FR-1434: the 31st call in a minute gets rate_limited with the seconds, then it opens again', async () => {
    const { owner } = await family();
    const a = await connectAs(owner);
    const other = await connectAs(owner);
    const t0 = Date.now();
    setClock(() => new Date(t0));
    // Sent together: each one is counted.
    const first = await Promise.all(Array.from({ length: 30 }, () => getDay(a)));
    expect(first.filter((r) => r.body.result.isError)).toEqual([]);
    setClock(() => new Date(t0 + 20_000));
    const over = (await getDay(a)).body.result;
    expect(over.structuredContent.error).toMatchObject({ code: 'rate_limited', waitSeconds: 40 });
    expect(over.content[0].text).toBe(
      'Too many calls in a minute. Wait 40 seconds, then try again.',
    );
    // Once it is over, more calls write nothing.
    const row = () =>
      env.DB.prepare('SELECT window_calls, last_used_at FROM agent_connection WHERE client_id = ?')
        .bind(a.clientId)
        .first<Json>();
    const before = await row();
    setClock(() => new Date(t0 + 30_000));
    expect((await getDay(a)).body.result.isError).toBe(true);
    expect(await row()).toEqual(before);
    // The other connection has its own count.
    expect((await getDay(other)).body.result.isError).toBeUndefined();
    setClock(() => new Date(t0 + MIN));
    expect((await getDay(a)).body.result.isError).toBeUndefined();
  });
});

describe('CK-1435 where there is no OAuth store', () => {
  it("FR-1435: /mcp and every 014 address answer 404 JSON on Dad's app", async () => {
    const { owner } = await setupCircle();
    const bare = { ...env, OAUTH_KV: undefined } as typeof env;
    for (const [method, path] of [
      ['GET', '/mcp'],
      ['POST', '/mcp'],
      ['GET', '/mcp/x'],
      ['GET', '/oauth/authorize'],
      ['POST', '/oauth/register'],
      ['POST', '/oauth/token'],
      ['GET', '/.well-known/oauth-authorization-server'],
      ['GET', '/.well-known/oauth-protected-resource/mcp'],
      ['GET', '/api/agents'],
    ] as const) {
      const res = await go(path, { method, headers: { Cookie: cookieOf(owner) } }, bare);
      expect([path, res.status]).toEqual([path, 404]);
      expect(res.headers.get('Content-Type')).toContain('application/json');
      expect(((await res.json()) as Json).error.code).toBe('not_found');
    }
    const me = await go('/api/me', { headers: { Cookie: cookieOf(owner) } }, bare);
    expect('assistants' in ((await me.json()) as Json)).toBe(false);
    const there = await go('/api/me', { headers: { Cookie: cookieOf(owner) } });
    expect(((await there.json()) as Json).assistants).toBe(true);
  });

  it('FR-1435: the chart does not go through the OAuth library', async () => {
    const bindings = { ...env };
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request(`${ORIGIN}/api/health`), bindings, ctx);
    await waitOnExecutionContext(ctx);
    expect(res.status).toBe(200);
    expect(bindings.OAUTH_PROVIDER).toBeUndefined();
  });

  it('FR-1435: an unknown address under /oauth/ is not the app page', async () => {
    const res = await go('/oauth/anything');
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toContain('application/json');
  });
});

describe('NFR-1406 the migration', () => {
  it('NFR-1406: only adds a table and a column that is off', async () => {
    await setupCircle();
    const c = await env.DB.prepare('SELECT agents_enabled FROM circle').first<Json>();
    expect(c.agents_enabled).toBe(0);
  });
});
