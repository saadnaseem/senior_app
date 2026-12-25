import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { PIN, Phone, enterPin, joinAs, letInAs, setupCircle } from './helpers';

const pushKeys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

describe('CK-10 PIN change and new link', () => {
  it('FR-022: any member can read the invite link', async () => {
    const { token } = await setupCircle();
    const p = new Phone('203.0.113.40');
    await joinAs(p, token, { newName: 'Sara' });
    const r = await p.req('GET', '/api/circle/invite');
    expect(r.status).toBe(200);
    expect(r.body.inviteUrl).toBe(`https://care.test/join/${token}`);
  });

  it('FR-017, 018 FR-1836 (D-044): a new PIN signs out every phone but the one it was set on', async () => {
    const { owner, token, ownerId } = await setupCircle();
    const sara = new Phone('203.0.113.41');
    await joinAs(sara, token, { newName: 'Sara' });
    const saraId = (await sara.req('GET', '/api/me')).body.member.id;
    const tablet = new Phone('203.0.113.45');
    await letInAs(owner, tablet, token, ownerId); // the admin's own second phone
    for (const p of [owner, sara, tablet]) expect((await p.req('GET', '/api/me')).status).toBe(200);

    expect((await owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
    for (const p of [sara, tablet]) {
      expect((await p.req('GET', '/api/today')).body.error.code).toBe('not_signed_in');
    }
    // The old PIN is refused; with the new one Sara is back under her own name, on her phone.
    expect((await enterPin(sara, token, PIN)).status).toBe(401);
    const back = await enterPin(sara, token, '135790');
    const j = await sara.req('POST', '/api/invite/join', {
      token,
      joinTicket: back.body.joinTicket,
      memberId: saraId,
    });
    expect(j.status).toBeLessThan(300);
    expect((await sara.req('GET', '/api/me')).body.member.id).toBe(saraId);
  });

  it('FR-017, 007 FR-609: the signed-out phones get no more alerts; the phone it was set on does', async () => {
    const { owner, token, ownerId } = await setupCircle();
    const sara = new Phone('203.0.113.41');
    await joinAs(sara, token, { newName: 'Sara' });
    const url = (n: number) => `https://fcm.googleapis.com/fcm/send/pin/${n}`;
    const subs = async () =>
      (
        await env.DB.prepare('SELECT member_id, endpoint FROM push_subscription').all<{
          member_id: string;
          endpoint: string;
        }>()
      ).results;
    const add = (p: Phone, n: number) =>
      p.req('POST', '/api/alerts/push/subscribe', { endpoint: url(n), keys: pushKeys });
    await add(owner, 1);
    await add(owner, 2); // the admin's other phone
    await add(sara, 3);
    expect(await subs()).toHaveLength(3);
    const set = (body: object) => owner.req('POST', '/api/circle/pin', body);
    expect((await set({ newPin: '135790', endpoint: url(1) })).status).toBe(200);
    expect(await subs()).toEqual([{ member_id: ownerId, endpoint: url(1) }]);
  });

  it('FR-017: someone who is not an admin signs nobody out', async () => {
    const { owner, token } = await setupCircle();
    const sara = new Phone('203.0.113.41');
    await joinAs(sara, token, { newName: 'Sara' });
    expect((await sara.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(403);
    expect((await owner.req('GET', '/api/me')).status).toBe(200);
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
