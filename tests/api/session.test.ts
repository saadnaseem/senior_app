import { describe, expect, it } from 'vitest';
import { DAY, Phone, freezeClock, joinAs, setupCircle } from './helpers';

describe('CK-04 sessions', () => {
  it('FR-012: circle data needs a session', async () => {
    const p = new Phone();
    await setupCircle();
    for (const path of ['/api/me', '/api/members', '/api/circle/invite']) {
      const r = await p.req('GET', path);
      expect(r.status).toBe(401);
      expect(r.body.error.code).toBe('not_signed_in');
    }
  });

  it('FR-012: a forged or tampered cookie is refused', async () => {
    const { owner } = await setupCircle();
    const raw = owner.cookies.get('cc_session')!;
    owner.cookies.set('cc_session', raw.slice(0, -4) + 'AAAA');
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
  });

  it('FR-011: still signed in after 89 days unused, signed out after 91', async () => {
    const advance = freezeClock();
    const { owner } = await setupCircle();
    advance(89 * DAY);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
  });

  it('FR-011: 91 days without use signs the phone out', async () => {
    const advance = freezeClock();
    const { owner } = await setupCircle();
    advance(91 * DAY);
    const r = await owner.req('GET', '/api/me');
    expect(r.status).toBe(401);
  });

  it('FR-011: use rolls the window forward', async () => {
    const advance = freezeClock();
    const { owner } = await setupCircle();
    advance(60 * DAY);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
    advance(60 * DAY); // 120 days after sign-in, 60 after last use
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
  });

  it('FR-015: signing out ends only this phone, not the same person on another phone', async () => {
    const { owner, token, ownerId } = await setupCircle();
    const tablet = new Phone();
    expect((await joinAs(tablet, token, { memberId: ownerId })).status).toBe(201);
    expect((await owner.req('POST', '/api/logout')).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
    expect((await tablet.req('GET', '/api/me')).status).toBe(200);
  });

  it('writes must be JSON', async () => {
    const { owner } = await setupCircle();
    const { app } = await import('../../src/worker');
    const { env } = await import('cloudflare:test');
    const r = await app.request(
      'https://care.test/api/logout',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Cookie: `cc_session=${owner.cookies.get('cc_session')}`,
        },
        body: 'x=1',
      },
      env,
    );
    expect(r.status).toBe(415);
  });
});
