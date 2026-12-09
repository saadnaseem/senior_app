import { describe, expect, it } from 'vitest';
import { MIN, Phone, countingEnv, freezeClock, setupCircle } from './helpers';
import { _resetCircleGuess } from '../../src/worker/lib/session';

// 003 NFR-208 (IMP-093): database round trips in a row per request.
describe('NFR-208 round trips', () => {
  async function ready() {
    // 07:00 in Karachi: the item exists before its 08:00 dose, then the clock moves to 08:30.
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const { owner } = await setupCircle();
    const add = await owner.req('POST', '/api/schedule', {
      kind: 'medicine',
      name: 'Aspirin',
      doseText: '1 tablet',
      times: ['08:00'],
    });
    expect(add.status).toBe(201);
    advance(90 * MIN);
    await owner.req('GET', '/api/today'); // the isolate has now seen the circle
    return owner;
  }
  async function count(phone: Phone, method: string, path: string, body?: unknown) {
    const { env, stats } = countingEnv();
    phone.env = env;
    try {
      const r = await phone.req(method, path, body);
      return { r, trips: stats.trips };
    } finally {
      phone.env = (await import('cloudflare:test')).env;
    }
  }

  it('NFR-208: Today takes 1 round trip, a tap and its undo 2 each', async () => {
    const owner = await ready();
    const t = await count(owner, 'GET', '/api/today');
    expect(t.r.status).toBe(200);
    expect(t.trips).toBe(1);

    const dose = t.r.body.doses.find((d: { name: string }) => d.name === 'Aspirin');
    const g = await count(owner, 'POST', '/api/doses', {
      itemId: dose.itemId,
      at: dose.at,
      status: 'given',
    });
    expect(g.r.status).toBe(201);
    expect(g.r.body.record.status).toBe('given');
    expect(g.trips).toBe(2);

    const time = await count(owner, 'POST', `/api/doses/${g.r.body.record.id}/time`, {
      givenAt: new Date(Date.parse('2026-12-06T03:20:00Z')).toISOString(),
    });
    expect(time.r.status).toBe(200);
    expect(time.trips).toBe(2);

    const u = await count(owner, 'POST', `/api/doses/${time.r.body.record.id}/undo`);
    expect(u.r.status).toBe(200);
    expect(u.r.body.record).toBeNull();
    expect(u.trips).toBe(2);
  });

  it('NFR-208: a phone without a session gets not_signed_in and nothing is written', async () => {
    const owner = await ready();
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const stranger = new Phone('203.0.113.9');
    const g = await count(stranger, 'POST', '/api/doses', {
      itemId: dose.itemId,
      at: dose.at,
      status: 'given',
    });
    expect(g.r.status).toBe(401);
    expect(g.trips).toBe(0);
    expect((await owner.req('GET', '/api/today')).body.doses[0].record).toBeNull();
  });

  it('NFR-208: a signed-out phone with an old cookie cannot record, even with reads ahead', async () => {
    const owner = await ready();
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const old = new Phone();
    old.cookies = new Map(owner.cookies);
    expect((await owner.req('POST', '/api/logout')).status).toBeLessThan(300);
    const g = await old.req('POST', '/api/doses', {
      itemId: dose.itemId,
      at: dose.at,
      status: 'given',
    });
    expect(g.status).toBe(401);
    const t = await old.req('GET', '/api/today');
    expect(t.status).toBe(401);
  });

  it('NFR-208: with no circle seen yet the answer is the same, one trip more', async () => {
    const owner = await ready();
    _resetCircleGuess();
    const t = await count(owner, 'GET', '/api/today');
    expect(t.r.status).toBe(200);
    expect(t.trips).toBe(2);
  });
});
