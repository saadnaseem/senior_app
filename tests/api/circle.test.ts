import { describe, expect, it } from 'vitest';
import { PIN, Phone, enterPin, joinAs, setupCircle } from './helpers';

describe('CK-10 PIN change and new link', () => {
  it('FR-022: any member can read the invite link', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.40');
    await joinAs(p, token, { newName: 'Sara' });
    const r = await p.req('GET', '/api/circle/invite');
    expect(r.status).toBe(200);
    expect(r.body.inviteUrl).toBe(`https://care.test/join/${token}`);
  });

  it('FR-017: after a PIN change the old PIN fails, the new one works, and sessions stay signed in', async () => {
    const { owner, token } = await setupCircle();
    const sara = new Phone('203.0.113.41');
    await joinAs(sara, token, { newName: 'Sara' });
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    expect((await enterPin(new Phone('203.0.113.42'), token, PIN)).status).toBe(401);
    expect((await enterPin(new Phone('203.0.113.43'), token, '135790')).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
    expect((await sara.req('GET', '/api/me')).status).toBe(200);
  });

  it('FR-017: a join ticket from the old PIN stops working the moment the PIN changes', async () => {
    const { owner, token } = await setupCircle();
    const late = new Phone('203.0.113.44');
    const p = await enterPin(late, token, PIN);
    expect(p.status).toBe(200);
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    const j = await late.req('POST', '/api/invite/join', {
      token: token,
      joinTicket: p.body.joinTicket,
      newName: 'Late',
    });
    expect(j.status).toBe(401);
    expect(j.body.error.code).toBe('ticket_expired');
  });

  it('FR-017: the new PIN must be 6 digits', async () => {
    const { owner } = await setupCircle();
    expect((await owner.req('POST', '/api/circle/pin', { newPin: '12ab56' })).status).toBe(400);
  });

  it('FR-018: a new link voids the old one at once, and sessions stay signed in', async () => {
    const { owner, token } = await setupCircle();
    const sara = new Phone('203.0.113.44');
    await joinAs(sara, token, { newName: 'Sara' });
    const r = await owner.req('POST', '/api/circle/invite/rotate', {});
    const fresh = String(r.body.inviteUrl).split('/join/')[1]!;
    expect(fresh).not.toBe(token);
    expect((await new Phone().req('POST', '/api/invite/lookup', { token: token })).status).toBe(
      404,
    );
    expect((await new Phone().req('POST', '/api/invite/lookup', { token: fresh })).status).toBe(
      200,
    );
    expect((await sara.req('GET', '/api/me')).status).toBe(200);
  });

  it('FR-018: a join ticket issued for the old link cannot be used after rotation', async () => {
    const { owner, token } = await setupCircle();
    const p = new Phone('203.0.113.45');
    const t = await enterPin(p, token);
    const r = await owner.req('POST', '/api/circle/invite/rotate', {});
    const fresh = String(r.body.inviteUrl).split('/join/')[1]!;
    const join = await p.req('POST', '/api/invite/join', {
      token: fresh,
      joinTicket: t.body.joinTicket,
      newName: 'Sneaky',
    });
    expect(join.status).toBe(401);
  });
});
