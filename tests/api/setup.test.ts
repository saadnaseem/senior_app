import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Phone, SETUP, setupCircle } from './helpers';

describe('CK-03 setup', () => {
  it('FR-001: reports setup needed while no circle exists, and not after', async () => {
    const p = new Phone();
    expect((await p.req('GET', '/api/setup/status')).body).toEqual({ setupNeeded: true });
    await setupCircle();
    expect((await p.req('GET', '/api/setup/status')).body).toEqual({ setupNeeded: false });
  });

  it('FR-002: a wrong setup code is refused and creates nothing', async () => {
    const p = new Phone();
    const r = await p.req('POST', '/api/setup', { ...SETUP, setupCode: 'nope' });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe('setup_code_wrong');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM circle').first<{ n: number }>();
    expect(n?.n).toBe(0);
  });

  it('FR-002 (IMP-352): if the sign-in cannot be saved, no chart is made and setup can be done again', async () => {
    const p = new Phone();
    await env.DB.exec('ALTER TABLE session RENAME TO session_away');
    const failed = await p.req('POST', '/api/setup', SETUP);
    await env.DB.exec('ALTER TABLE session_away RENAME TO session');
    expect(failed.status).toBe(500);
    const n = await env.DB.prepare(
      'SELECT (SELECT COUNT(*) FROM circle) + (SELECT COUNT(*) FROM member) AS n',
    ).first<{ n: number }>();
    expect(n?.n).toBe(0);
    expect((await p.req('GET', '/api/setup/status')).body).toEqual({ setupNeeded: true });
    expect((await p.req('POST', '/api/setup', SETUP)).status).toBe(201);
    expect((await p.req('GET', '/api/me')).status).toBe(200);
  });

  it('FR-002: valid setup creates the circle, an admin member, signs them in and returns the link', async () => {
    const p = new Phone();
    const r = await p.req('POST', '/api/setup', SETUP);
    expect(r.status).toBe(201);
    expect(r.body.inviteUrl).toMatch(/^https:\/\/care\.test\/join\/[A-Za-z0-9_-]{32}$/);
    const me = await p.req('GET', '/api/me');
    expect(me.body).toMatchObject({
      member: { name: 'Omar', isAdmin: true },
      circle: { recipientName: 'Dad', timeZone: 'Asia/Karachi' },
    });
  });

  it('FR-002: refuses a bad time zone, a short PIN and a blank name', async () => {
    const p = new Phone();
    for (const bad of [{ timeZone: 'Mars/Base' }, { pin: '1234' }, { adminName: '   ' }]) {
      const r = await p.req('POST', '/api/setup', { ...SETUP, ...bad });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('invalid_input');
    }
  });

  it('FR-003 / CON-002: a second setup is refused and there is still one circle', async () => {
    await setupCircle();
    const r = await new Phone().req('POST', '/api/setup', { ...SETUP, recipientName: 'Mum' });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('setup_done');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM circle').first<{ n: number }>();
    expect(n?.n).toBe(1);
  });

  it('CON-001: the API offers no password, email or third-party sign-in route', async () => {
    const p = new Phone();
    for (const path of ['/api/login', '/api/auth/google', '/api/password/reset', '/api/register']) {
      expect((await p.req('POST', path, {})).status).toBe(404);
    }
  });
});
