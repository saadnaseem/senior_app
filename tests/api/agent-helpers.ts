// 014: an assistant, driven the way a real one is: through the Worker's own fetch, OAuth library
// included. Shared by the 014 API tests.
import { createExecutionContext, env, waitOnExecutionContext } from 'cloudflare:test';
import { expect } from 'vitest';
import worker from '../../src/worker';
import { Phone, joinAs, setupCircle } from './helpers';

export const ORIGIN = 'https://care.test';
export const CALLBACK = 'https://assistant.example/callback';
export const OFF = 'AI assistants are turned off for this family.';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export async function go(path: string, init: RequestInit = {}, bindings: typeof env = env) {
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

export const cookieOf = (p: Phone) => [...p.cookies].map(([k, v]) => `${k}=${v}`).join('; ');

/** /api/agents as this phone, through the Worker's fetch. */
export async function agentsApi(p: Phone, method = 'GET', path = '', body?: unknown) {
  const res = await go(`/api/agents${path}`, {
    method,
    headers: { Cookie: cookieOf(p), 'Content-Type': 'application/json' },
    ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
  });
  return { status: res.status, body: (await res.json()) as Json };
}
export const turn = (p: Phone, enabled: boolean) => agentsApi(p, 'POST', '/setting', { enabled });

export const register = (ip = '198.51.100.7', name = 'Claude') =>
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

export const VERIFIER = 'a-code-verifier-that-is-long-enough-for-pkce-0123456789';
export async function authorizePath(clientId: string) {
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

export const hidden = (html: string, name: string) =>
  new RegExp(`name="${name}" value="([^"]*)"`).exec(html)?.[1] ?? '';

/** Open the connect page as this phone; `press` sends the form. */
export async function openConsent(p: Phone, clientId: string) {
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

export const token = (body: Record<string, string>) =>
  go('/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });

export interface Assistant {
  clientId: string;
  access: string;
  refresh: string;
}

/** Register, Allow, exchange the code: a connected assistant. */
export async function connectAs(p: Phone, clientId?: string): Promise<Assistant> {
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

export const refresh = (a: Assistant) =>
  token({ grant_type: 'refresh_token', refresh_token: a.refresh, client_id: a.clientId });

export async function rpc(access: string, method: string, params: unknown = {}, bindings = env) {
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
export const getDay = (a: Assistant, args: Record<string, unknown> = {}) =>
  rpc(a.access, 'tools/call', { name: 'get_day', arguments: args });

/** A family with assistants on, its admin's phone and one member's. */
export async function family() {
  const { owner, token: invite, ownerId } = await setupCircle();
  const ayesha = new Phone('203.0.113.9');
  await joinAs(ayesha, invite, { newName: 'Ayesha' });
  const ayeshaId = (await ayesha.req('GET', '/api/me')).body.member.id as string;
  expect((await turn(owner, true)).status).toBe(200);
  return { owner, ownerId, ayesha, ayeshaId };
}

export const kvKeys = async (prefix: string) =>
  (await env.OAUTH_KV!.list({ prefix })).keys.map((k) => k.name);
