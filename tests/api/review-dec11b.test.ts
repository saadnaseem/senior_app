// Fixes from the review of 2026-12-11 (001 FR-068, and claim-once checks the testing review asked for).
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setClock } from '../../src/worker/lib/clock';
import { setOutbound } from '../../src/worker/lib/outbound';
import { DAY, Phone, enterPin, freezeClock, joinAs, setupCircle } from './helpers';

afterEach(() => {
  setClock(null);
  setOutbound(null);
});

const circleId = async () =>
  (await env.DB.prepare('SELECT id FROM circle').first<{ id: string }>())!.id;

const failures = async (key: string) =>
  (
    await env.DB.prepare('SELECT failures FROM pin_attempt WHERE key = ?')
      .bind(key)
      .first<{ failures: number }>()
  )?.failures ?? 0;

/** Puts the circle's 24-hour counter at `n` tries, as if earlier guesses had been made. */
async function dayCount(id: string, n: number, lockedUntil: string | null = null) {
  const t = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO pin_attempt (key, failures, window_start, locked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, window_start = excluded.window_start,
       locked_until = excluded.locked_until`,
  )
    .bind(`circle-day:${id}`, n, t, lockedUntil)
    .run();
}

describe('CK-068 FR-068 the family-wide PIN counters', () => {
  it('FR-068: tries from a phone that is already locked leave the circle counters alone', async () => {
    const c = await setupCircle();
    const id = await circleId();
    const guesser = new Phone('192.0.2.140');
    for (let i = 0; i < 5; i++) await enterPin(guesser, c.token, '000000');
    // The phone is locked; it keeps going.
    for (let i = 0; i < 70; i++)
      expect((await enterPin(guesser, c.token, '000000')).status).toBe(429);
    expect(await failures(`circle-day:${id}`)).toBe(5);
    expect(await failures(`circle:${id}`)).toBe(5);
    // Family on another network can still join.
    expect((await joinAs(new Phone('203.0.113.141'), c.token, { newName: 'Sara' })).status).toBe(
      201,
    );
  });

  it('FR-068: a lock reached by tries arriving together tells the admins exactly once', async () => {
    freezeClock(Date.parse('2026-12-06T10:00:00Z'));
    const c = await setupCircle();
    const id = await circleId();
    await env.DB.prepare(
      "UPDATE circle SET telegram_chat_id = '-100777', telegram_chat_title = 'Family' WHERE id = ?",
    )
      .bind(id)
      .run();
    const calls: string[] = [];
    setOutbound(async (url) => {
      calls.push(url);
      return new Response('{"ok":true}', { status: 200 });
    });
    await dayCount(id, 57);
    const tries = await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        enterPin(new Phone(`198.51.100.${i + 1}`), c.token, '000000'),
      ),
    );
    expect(tries.filter((r) => r.status === 429).length).toBeGreaterThan(0);
    await vi.waitFor(() => expect(calls.length).toBeGreaterThan(0));
    // Later tries see the lock already set and send nothing more.
    for (let i = 0; i < 3; i++)
      await enterPin(new Phone(`198.51.100.${i + 50}`), c.token, '000000');
    await new Promise((r) => setTimeout(r, 100)); // gstack-timing-ok: lets any extra notice land before counting
    expect(calls.filter((u) => u.includes('api.telegram.org'))).toHaveLength(1);
  });

  it('FR-068: a new invite link lets the family join at once', async () => {
    const c = await setupCircle();
    const id = await circleId();
    await dayCount(id, 0, new Date(Date.now() + 20 * 3_600_000).toISOString());
    expect((await enterPin(new Phone('203.0.113.150'), c.token)).status).toBe(429);
    const r = await c.owner.req('POST', '/api/circle/invite/rotate', {});
    const fresh = String(r.body.inviteUrl).split('/join/')[1]!;
    expect((await joinAs(new Phone('203.0.113.151'), fresh, { newName: 'Sara' })).status).toBe(201);
  });

  it('FR-068: a new PIN lets the family join at once', async () => {
    const c = await setupCircle();
    const id = await circleId();
    await dayCount(id, 0, new Date(Date.now() + 20 * 3_600_000).toISOString());
    expect((await c.owner.req('POST', '/api/circle/pin', { newPin: '135790' })).status).toBe(200);
    expect((await enterPin(new Phone('203.0.113.152'), c.token, '135790')).status).toBe(200);
  });
});

describe('CK-059 FR-059 claim-once, checked on its own', () => {
  async function ask(token: string, memberId: string) {
    const tablet = new Phone('203.0.113.160');
    const p = await enterPin(tablet, token);
    const r = await tablet.req('POST', '/api/invite/request', {
      token,
      joinTicket: p.body.joinTicket,
      memberId,
    });
    return { tablet, requestId: r.body.requestId as string };
  }

  it('FR-059: Let in alone records the phone, before the phone checks', async () => {
    const c = await setupCircle();
    const { tablet, requestId } = await ask(c.token, c.ownerId);
    expect(
      (await c.owner.req('POST', `/api/members/requests/${requestId}`, { letIn: true })).status,
    ).toBe(200);
    expect((await joinAs(tablet, c.token, { memberId: c.ownerId })).status).toBe(201);
  });

  it('FR-059: a declined phone is not recorded and still cannot take the name', async () => {
    const c = await setupCircle();
    const { tablet, requestId } = await ask(c.token, c.ownerId);
    expect(
      (await c.owner.req('POST', `/api/members/requests/${requestId}`, { letIn: false })).status,
    ).toBe(200);
    const r = await joinAs(tablet, c.token, { memberId: c.ownerId });
    expect(r.status).toBe(403);
    expect(r.body.error.code).toBe('phone_not_known');
  });
});

describe('CK-934 FR-934 same-name item dates from the real database', () => {
  it('FR-934: two items with one name both get their first care date', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
    const c = await setupCircle();
    for (let i = 0; i < 2; i++)
      await c.owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: 'Vitamin D',
        doseText: '',
        times: ['09:00'],
      });
    advance(DAY);
    const r = await c.owner.req('GET', '/api/report?from=2026-12-06&to=2026-12-06');
    expect(r.status).toBe(200);
    const same = r.body.items.filter((i: { name: string }) => i.name === 'Vitamin D');
    expect(same).toHaveLength(2);
    for (const i of same) expect(i.addedOn).toBe('2026-12-06');
  });
});
