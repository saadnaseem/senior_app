import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// Test push subscription keys (a real P-256 point + 16-byte secret, base64url).
const P256DH =
  'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM';
const AUTH = 'tBHItJI5svbpez7KI4CCXg';
const keys = { p256dh: P256DH, auth: AUTH };

function standIn() {
  const calls: string[] = [];
  setOutbound(async (url) => {
    calls.push(url);
    if (url.includes('api.telegram.org')) return Response.json({ ok: true });
    return new Response(null, { status: 201 });
  });
  return calls;
}
const pushes = (calls: string[]) =>
  calls.filter((u) => u.startsWith('https://fcm.googleapis.com/fcm/send'));
const telegram = (calls: string[]) => calls.filter((u) => u.includes('/sendMessage'));

describe('CK-56 sign-out drops the phone, coverage is shown (IMP-014, IMP-013)', () => {
  it('007 FR-609: sign-out with the endpoint deletes that subscription on the server', async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const ep = 'https://fcm.googleapis.com/fcm/send/sub/a';
    await ayesha.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys });
    const calls = standIn();
    expect((await ayesha.req('POST', '/api/logout', { endpoint: ep })).status).toBe(200);
    expect((await owner.req('GET', '/api/alerts/settings')).body.coverage.phones).toBe(0);
    await owner.req('POST', '/api/alerts/test-all');
    expect(pushes(calls)).toEqual([]);
  });

  it("007 FR-609: sign-out cannot drop someone else's phone; sign-out without a body still works", async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const ownerEp = 'https://fcm.googleapis.com/fcm/send/sub/o';
    await owner.req('POST', '/api/alerts/push/subscribe', { endpoint: ownerEp, keys });
    expect((await ayesha.req('POST', '/api/logout', { endpoint: ownerEp })).status).toBe(200);
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(1);
    expect((await owner.req('POST', '/api/logout')).status).toBe(200);
    expect((await owner.req('GET', '/api/me')).status).toBe(401);
  });

  it('007 FR-610: subscribing again with the same endpoint is an upsert, not a second phone', async () => {
    freezeClock();
    const { owner } = await setupCircle();
    const ep = 'https://fcm.googleapis.com/fcm/send/sub/o';
    await owner.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys });
    await owner.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys });
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(1);
  });

  it('007 FR-601 (IMP-357): an endpoint moves to another member only with the keys it has', async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const ep = 'https://fcm.googleapis.com/fcm/send/sub/o';
    await owner.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys });
    // Knowing the address is not enough: other keys would only break the owner's alerts.
    const other = { p256dh: keys.p256dh, auth: 'AAAAAAAAAAAAAAAAAAAAAA' };
    const taken = await ayesha.req('POST', '/api/alerts/push/subscribe', {
      endpoint: ep,
      keys: other,
    });
    expect(taken.status).toBe(400);
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(1);
    expect((await ayesha.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(0);
    // The same phone, signed in as someone else: it has the keys, so it moves.
    expect(
      (await ayesha.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys })).status,
    ).toBe(201);
    expect((await owner.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(0);
    expect((await ayesha.req('GET', '/api/alerts/settings')).body.push.myDevices).toBe(1);
    // Its own phone may still get new keys.
    expect(
      (await ayesha.req('POST', '/api/alerts/push/subscribe', { endpoint: ep, keys: other }))
        .status,
    ).toBe(201);
  });

  it('007 FR-612: coverage counts phones and people in the circle and the group', async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    expect((await owner.req('GET', '/api/alerts/settings')).body.coverage).toMatchObject({
      phones: 0,
      people: 0,
      telegram: false,
    });
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    standIn();
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    for (const n of [1, 2])
      await owner.req('POST', '/api/alerts/push/subscribe', {
        endpoint: `https://fcm.googleapis.com/fcm/send/sub/o${n}`,
        keys,
      });
    await ayesha.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sub/a',
      keys,
    });
    expect((await ayesha.req('GET', '/api/alerts/settings')).body.coverage).toMatchObject({
      phones: 3,
      people: 2,
      telegram: true,
    });
  });

  it('007 FR-612: an admin test alert goes to every phone and the group; others may not send it', async () => {
    freezeClock();
    const { owner, token } = await setupCircle();
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    const calls = standIn();
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    await owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sub/o',
      keys,
    });
    await ayesha.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/sub/a',
      keys,
    });
    calls.length = 0;
    expect((await ayesha.req('POST', '/api/alerts/test-all')).status).toBe(403);
    const r = await owner.req('POST', '/api/alerts/test-all');
    expect(r.body).toEqual({ phones: 2, telegram: 1, failed: 0 });
    expect(pushes(calls).sort()).toEqual([
      'https://fcm.googleapis.com/fcm/send/sub/a',
      'https://fcm.googleapis.com/fcm/send/sub/o',
    ]);
    expect(telegram(calls)).toHaveLength(1);
  });
});

describe('CK-57 a late snooze still ends with "snooze over" (IMP-035)', () => {
  it('005 FR-411: snoozed at +118 min, the snooze-over alert goes at +128, then nothing', async () => {
    // 07:00 in Karachi; insulin at 08:00 (03:00Z).
    const start = Date.parse('2026-12-06T02:00:00Z');
    const advance = freezeClock(start);
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Insulin',
        times: ['08:00'],
      })
    ).body;
    const calls = standIn();
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    let elapsed = 0;
    const to = (min: number) => {
      advance(min * MIN - elapsed);
      elapsed = min * MIN;
    };
    const run = () => sweep(env, start + elapsed);
    to(60 + 105);
    await run();
    to(60 + 118);
    const at = (await owner.req('GET', '/api/today')).body.doses[0].at;
    expect((await owner.req('POST', '/api/alerts/snooze', { itemId: item.id, at })).status).toBe(
      200,
    );
    to(60 + 125);
    expect((await run()).sent).toBe(0); // the +120 stage waits for the snooze
    calls.length = 0;
    to(60 + 128);
    expect((await run()).sent).toBe(1);
    expect(telegram(calls)).toHaveLength(1);
    to(60 + 129);
    expect((await run()).sent).toBe(0);
    to(60 + 140);
    expect((await run()).open).toBe(0);
  });
});
