import { env } from 'cloudflare:test';
import { app } from '../../src/worker';
import { setClock } from '../../src/worker/lib/clock';

export const PIN = '482915';
export const SETUP = {
  setupCode: 'test-setup-code',
  recipientName: 'Dad',
  timeZone: 'Asia/Karachi',
  adminName: 'Omar',
  pin: PIN,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** A browser on one phone: its own cookie jar and network address. */
export class Phone {
  cookies = new Map<string, string>();
  /** Swap in another env for one request (NFR-208: a D1 that counts round trips). */
  env: typeof env = env;
  constructor(public ip = '203.0.113.1') {}

  async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { 'CF-Connecting-IP': this.ip, ...extra };
    if (method !== 'GET') headers['Content-Type'] = 'application/json';
    if (this.cookies.size) {
      headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    const res = await app.request(
      `https://care.test${path}`,
      { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) },
      this.env,
    );
    for (const sc of res.headers.getSetCookie()) {
      const [pair = '', ...attrs] = sc.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i).trim();
      const v = pair.slice(i + 1);
      if (v === '' || attrs.some((a) => /max-age=0/i.test(a))) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const text = await res.text();
    let json: Json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, body: json as Json, text, headers: res.headers };
  }
}

export async function setupCircle() {
  const owner = new Phone();
  const r = await owner.req('POST', '/api/setup', SETUP);
  if (r.status !== 201) throw new Error(`setup failed: ${r.text}`);
  const token = String(r.body.inviteUrl).split('/join/')[1]!;
  return { owner, token, ownerId: (await owner.req('GET', '/api/me')).body.member.id as string };
}

export async function enterPin(phone: Phone, token: string, pin = PIN) {
  return phone.req('POST', '/api/invite/pin', { token: token, pin });
}

export async function joinAs(
  phone: Phone,
  token: string,
  who: { newName: string } | { memberId: string },
) {
  const p = await enterPin(phone, token);
  if (p.status !== 200) throw new Error(`pin failed: ${p.text}`);
  return phone.req('POST', '/api/invite/join', {
    token: token,
    joinTicket: p.body.joinTicket,
    ...who,
  });
}

/**
 * 001 FR-058, FR-059: a phone that has not been used by this member asks, an admin lets it in,
 * and the phone's next check signs it in. Returns that check's response.
 */
export async function letInAs(admin: Phone, phone: Phone, token: string, memberId: string) {
  const p = await enterPin(phone, token);
  if (p.status !== 200) throw new Error(`pin failed: ${p.text}`);
  const r = await phone.req('POST', '/api/invite/request', {
    token,
    joinTicket: p.body.joinTicket,
    memberId,
  });
  if (r.status !== 201) throw new Error(`request failed: ${r.text}`);
  const ok = await admin.req('POST', `/api/members/requests/${r.body.requestId}`, { letIn: true });
  if (ok.status !== 200) throw new Error(`let in failed: ${ok.text}`);
  return phone.req('POST', '/api/invite/request/check', { token, requestId: r.body.requestId });
}

/** Pin the clock; returns a function that moves it forward. */
export function freezeClock(start = Date.parse('2026-12-06T12:00:00Z')) {
  let t = start;
  setClock(() => new Date(t));
  return (ms: number) => {
    t += ms;
  };
}

export const MIN = 60_000;
export const DAY = 86_400_000;

const RAW = Symbol('raw');

/**
 * NFR-208: a D1 binding that counts round trips in a row. A call that starts while another is
 * still out rides the same trip (Promise.all, batch); one that starts with nothing out is a new
 * trip.
 */
export function countingEnv() {
  const stats = { trips: 0, calls: 0 };
  let out = 0;
  const track = <T>(p: () => Promise<T>): Promise<T> => {
    stats.calls++;
    if (out === 0) stats.trips++;
    out++;
    // Calls in one Promise.all start in the same tick, before any of them settles.
    return p().finally(() => {
      out--;
    });
  };
  const wrapStmt = (st: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(st, {
      get(target, prop) {
        if (prop === RAW) return target;
        if (prop === 'bind') return (...a: unknown[]) => wrapStmt(target.bind(...a));
        if (prop === 'first' || prop === 'all' || prop === 'run' || prop === 'raw')
          return (...a: unknown[]) =>
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            track(() => (target as any)[prop](...a));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (target as any)[prop];
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
  const db = new Proxy(env.DB, {
    get(target, prop) {
      if (prop === 'prepare') return (q: string) => wrapStmt(target.prepare(q));
      if (prop === 'batch')
        return (sts: D1PreparedStatement[]) =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          track(() => target.batch(sts.map((s) => (s as any)[RAW] ?? s)));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const v = (target as any)[prop];
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  return { env: { ...env, DB: db } as typeof env, stats };
}
