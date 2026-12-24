// December 2026 batch: caps that hold under a race (IMP-250), who is asking (IMP-268), the item
// filter (IMP-278).
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MIN, Phone, enterPin, freezeClock, joinAs, setupCircle } from './helpers';

describe('CK-250 limits hold when two people act at once', () => {
  it('FR-024: two joins at 19 members leave 20', async () => {
    const { token } = await setupCircle();
    for (let i = 1; i < 19; i++)
      await joinAs(new Phone(`198.51.100.${i}`), token, { newName: `P${i}` });
    const two = [new Phone('198.51.100.98'), new Phone('198.51.100.99')];
    const tickets = await Promise.all(two.map((p) => enterPin(p, token)));
    const r = await Promise.all(
      two.map((p, i) =>
        p.req('POST', '/api/invite/join', {
          token,
          joinTicket: tickets[i]!.body.joinTicket,
          newName: `Last${i}`,
        }),
      ),
    );
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)!.body.error.code).toBe('circle_full');
    const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM member').first<{ n: number }>();
    expect(n!.n).toBe(20);
  });

  it('FR-114: two items added at 29 leave 30, with no item missing its first version', async () => {
    const { owner } = await setupCircle();
    const add = (name: string) =>
      owner.req('POST', '/api/schedule', { kind: 'medicine', name, times: ['08:00'] });
    for (let i = 1; i < 30; i++) expect((await add(`M${i}`)).status).toBe(201);
    const r = await Promise.all([add('Last A'), add('Last B')]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    expect(r.find((x) => x.status === 409)!.body.error).toMatchObject({
      code: 'schedule_full',
      message: "Dad's schedule has 30 items, which is the most it can hold.",
    });
    const n = await env.DB.prepare(
      `SELECT (SELECT COUNT(*) FROM care_item) AS items,
              (SELECT COUNT(*) FROM care_item_version) AS versions`,
    ).first();
    expect(n).toEqual({ items: 30, versions: 30 });
  });
});

describe('CK-069 a request says which phone asks (IMP-268)', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
  it('FR-069: a request carries the device and time, and nothing about the place', async () => {
    freezeClock(Date.parse('2026-12-06T12:00:00Z'));
    const { owner, token, ownerId } = await setupCircle();
    const phone = new Phone('203.0.113.90');
    const p = await enterPin(phone, token);
    const body = { token, joinTicket: p.body.joinTicket, memberId: ownerId };
    await phone.req('POST', '/api/invite/request', body, { 'User-Agent': IPHONE });
    const list = (await owner.req('GET', '/api/members/requests')).body;
    expect(list).toEqual([
      {
        id: expect.any(String),
        memberId: ownerId,
        memberName: 'Omar',
        createdAt: '2026-12-06T12:00:00.000Z',
        device: 'iPhone',
      },
    ]);
    // Asked again by a browser that does not say: no guess.
    await phone.req('POST', '/api/invite/request', body);
    expect((await owner.req('GET', '/api/members/requests')).body[0].device).toBeNull();
  });
});

describe('CK-736 the "Which item" list (IMP-278)', () => {
  it('FR-736: scheduled items first, then only the stopped ones that were used', async () => {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00 in Karachi
    const { owner } = await setupCircle();
    const add = async (name: string) =>
      (
        await owner.req('POST', '/api/schedule', {
          kind: 'medicine',
          name,
          times: ['08:00'],
        })
      ).body as { id: string; version: number };
    const stop = (i: { id: string; version: number }) =>
      owner.req('DELETE', `/api/schedule/${i.id}`, { version: i.version });
    const used = await add('Amoxicillin');
    const unused = await add('Added by mistake');
    const now = await add('Metformin');
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses.find(
      (d: { itemId: string }) => d.itemId === used.id,
    );
    const mark = { itemId: used.id, at: dose.at, status: 'given' };
    expect((await owner.req('POST', '/api/doses', mark)).status).toBe(201);
    expect((await stop(used)).status).toBe(200);
    expect((await stop(unused)).status).toBe(200);

    const items = async (q = '') =>
      (await owner.req('GET', `/api/history/activity${q}`)).body.choices.items;
    expect(await items()).toEqual([
      { id: now.id, name: 'Metformin', stopped: false },
      { id: used.id, name: 'Amoxicillin', stopped: true },
    ]);
    // The item picked now stays, whatever it is.
    expect(await items(`?item=${unused.id}`)).toHaveLength(3);
  });
});
