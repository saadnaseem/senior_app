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
      env,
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
