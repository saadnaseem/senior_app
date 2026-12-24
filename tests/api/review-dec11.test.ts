// Fixes from the audit of 2026-12-10 built on 2026-12-11 (IMP-132, IMP-136, IMP-138, IMP-161).
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClock } from '../../src/worker/lib/clock';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, enterPin, freezeClock, joinAs, setupCircle } from './helpers';

const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

afterEach(() => {
  setClock(null);
  setOutbound(null);
});

describe('CK-066 FR-066 writes from another site are refused (IMP-138)', () => {
  it('FR-066: another Origin is 403; the same Origin and no Origin pass', async () => {
    const c = await setupCircle();
    const body = { kind: 'medicine', name: 'Vitamin D', doseText: '', times: ['09:00'] };
    const evil = await c.owner.req('POST', '/api/schedule', body, {
      Origin: 'https://evil.example',
    });
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe('wrong_origin');
    const same = await c.owner.req('POST', '/api/schedule', body, { Origin: 'https://care.test' });
    expect(same.status).toBe(201);
    const none = await c.owner.req('POST', '/api/schedule', { ...body, name: 'Fish oil' });
    expect(none.status).toBe(201);
    // Reads are not affected.
    const read = await c.owner.req('GET', '/api/today', undefined, {
      Origin: 'https://evil.example',
    });
    expect(read.status).toBe(200);
  });

  it('FR-066: the live socket from another site is refused', async () => {
    const c = await setupCircle();
    const r = await c.owner.req('GET', '/api/live', undefined, {
      Origin: 'https://evil.example',
      Upgrade: 'websocket',
    });
    expect(r.status).toBe(403);
  });
});

describe('CK-065 FR-065 a daily cap on wrong PINs for the whole circle (IMP-132)', () => {
  it('FR-065: tries left is the lowest counter, not only the phone', async () => {
    const { token } = await setupCircle();
    // 18 wrong tries from one network (cookieless phones): the network counter has 2 left.
    for (let i = 0; i < 18; i++) await enterPin(new Phone('192.0.2.90'), token, '000000');
    const r = await enterPin(new Phone('192.0.2.90'), token, '000000');
    expect(r.status).toBe(401);
    expect(r.body.error.triesLeft).toBe(1);
  });

  it('FR-065: the 60th wrong PIN in 24 hours pauses joining for a day and tells the admins once', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T10:00:00Z')); // 3:00 PM in Karachi
    const c = await setupCircle();
    // Connect a Telegram group and turn on alerts on the owner's phone.
    const { id } = (await env.DB.prepare('SELECT id FROM circle').first<{ id: string }>())!;
    await env.DB.prepare(
      "UPDATE circle SET telegram_chat_id = '-100777', telegram_chat_title = 'Family' WHERE id = ?",
    )
      .bind(id)
      .run();
    await c.owner.req('POST', '/api/alerts/push/subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/owner',
      keys,
    });
    const calls: { url: string; body: string }[] = [];
    setOutbound(async (url, init) => {
      calls.push({ url, body: typeof init?.body === 'string' ? init.body : '<push>' });
      return new Response('{"ok":true}', { status: 200 });
    });

    let n = 0;
    const wrong = () => enterPin(new Phone(`198.51.100.${(n++ % 250) + 1}`), c.token, '000000');
    // 29 a quarter hour stays under the 15-minute circle cap of 30.
    for (const batch of [29, 29]) {
      for (let i = 0; i < batch; i++) expect((await wrong()).status).toBe(401);
      advance(16 * MIN);
    }
    expect((await wrong()).status).toBe(401); // 59th
    const sixtieth = await wrong();
    expect(sixtieth.status).toBe(429);
    const retryAt = Date.parse(sixtieth.body.error.retryAt);
    expect(retryAt - Date.parse('2026-12-06T10:32:00Z')).toBeGreaterThanOrEqual(23 * 60 * MIN);

    // Hours later a real PIN from a new phone still waits.
    advance(3 * 60 * MIN);
    expect((await enterPin(new Phone('203.0.113.99'), c.token)).status).toBe(429);

    // The notice went out once: the Telegram group and the admin's phone, with no address.
    await vi.waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(2));
    const tg = calls.filter((x) => x.url.includes('api.telegram.org'));
    const push = calls.filter((x) => x.url.includes('fcm.googleapis.com'));
    expect(tg).toHaveLength(1);
    expect(push).toHaveLength(1);
    expect(tg[0]!.body).toContain('Joining is paused');
    expect(tg[0]!.body).not.toContain('198.51.100');
  });
});

describe('CK-616 FR-616 who has alerts on, by name (IMP-161)', () => {
  it('FR-616: coverage names each person with alerts on and their phone count', async () => {
    const c = await setupCircle();
    const sara = new Phone('203.0.113.20');
    await joinAs(sara, c.token, { newName: 'Sara' });
    for (const p of ['a', 'b'])
      await c.owner.req('POST', '/api/alerts/push/subscribe', {
        endpoint: `https://fcm.googleapis.com/fcm/send/${p}`,
        keys,
      });
    const r = await sara.req('GET', '/api/alerts/settings');
    expect(r.body.coverage.people).toBe(1);
    expect(r.body.coverage.phones).toBe(2);
    expect(r.body.coverage.who).toMatchObject([{ name: 'Omar', phones: 2 }]);
  });
});

describe('CK-273 FR-273 an insulin dose carries its last dose (IMP-136)', () => {
  it('FR-273: Today gives lastGiven for insulin only', async () => {
    freezeClock(Date.parse('2026-12-06T03:00:00Z')); // 08:00 in Karachi
    const c = await setupCircle();
    for (const [kind, name] of [
      ['insulin', 'Insulin glargine'],
      ['medicine', 'Vitamin D'],
    ] as const)
      await c.owner.req('POST', '/api/schedule', {
        kind,
        name,
        doseText: '10 units',
        times: ['07:00', '21:00'],
        countToday: true,
      });
    const t1 = await c.owner.req('GET', '/api/today');
    const ins = t1.body.doses.find(
      (d: { name: string; hhmm: string }) => d.name.startsWith('Insulin') && d.hhmm === '07:00',
    );
    expect(ins.lastGiven).toBeNull();
    const vit = t1.body.doses.find((d: { name: string }) => d.name === 'Vitamin D');
    expect(vit.lastGiven).toBeUndefined();
    const given = await c.owner.req('POST', '/api/doses', {
      itemId: ins.itemId,
      at: ins.at,
      status: 'given',
    });
    expect(given.status).toBe(201);
    const t2 = await c.owner.req('GET', '/api/today');
    const evening = t2.body.doses.find(
      (d: { name: string; hhmm: string }) => d.name.startsWith('Insulin') && d.hhmm === '21:00',
    );
    expect(evening.lastGiven).toEqual({ by: 'Omar', at: '2026-12-06T03:00:00.000Z' });
  });
});
