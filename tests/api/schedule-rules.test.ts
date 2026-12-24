// 002 FR-110 (IMP-284) a change waiting for tomorrow, and FR-147 (IMP-287) the High-alert tick.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { canGiveAll } from '../../src/shared/today';
import { MIN, Phone, freezeClock, setupCircle } from './helpers';

const START = Date.parse('2026-12-06T05:00:00Z'); // 10:00 in Karachi
const today = async (p: Phone) => (await p.req('GET', '/api/today')).body.doses;
const DAY = 24 * 60 * MIN;

async function waiting() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const base = { name: 'Insulin', doseText: '10 units', times: ['20:00'] };
  const item = (await c.owner.req('POST', '/api/schedule', { kind: 'insulin', ...base })).body;
  const put = (version: number, b: object) =>
    c.owner.req('PUT', `/api/schedule/${item.id}`, { ...base, version, ...b });
  const r = await put(1, { doseText: '12 units', startsTomorrow: true });
  expect(r.status).toBe(200);
  advance(5 * 60 * MIN); // 15:00
  const doses = async () =>
    (await today(c.owner)).map(
      (d: { name: string; doseText: string; hhmm: string }) => `${d.hhmm} ${d.name} ${d.doseText}`,
    );
  return { ...c, item, put, advance, doses };
}

describe('FR-110 a change waiting for tomorrow (IMP-284)', () => {
  it('FR-110: an edit saved while a "tomorrow" change is pending does not start that change today', async () => {
    const { put, doses, advance } = await waiting();
    // What a phone with the older app sends too: startsTomorrow false, no choice asked.
    const r = await put(2, { name: 'Night insulin', doseText: '12 units', startsTomorrow: false });
    expect(r.status).toBe(200);
    expect(r.body.startsAt).toBe('2026-12-06T19:00:00.000Z');
    expect(await doses()).toEqual(['20:00 Insulin 10 units']);
    advance(DAY);
    expect(await doses()).toEqual(['20:00 Night insulin 12 units']);
  });

  it('FR-110: an older page asked about new times: its "Start now" is not turned into tomorrow', async () => {
    const { put, doses } = await waiting();
    const r = await put(2, { doseText: '12 units', times: ['21:00'], startsTomorrow: false });
    expect(r.body).toMatchObject({ version: 3, startsAt: null, times: ['21:00'] });
    expect(await doses()).toEqual(['21:00 Insulin 12 units']);
  });

  it('FR-110: the older page also asked when only the waiting change moved the times', async () => {
    const { put, doses } = await waiting();
    await put(2, { doseText: '12 units', times: ['22:00'], startsNow: false });
    expect(await doses()).toEqual(['20:00 Insulin 10 units']);
    // Renamed there: today's 20:00 against 22:00 was asked, and Start now tapped.
    const old = { name: 'Night insulin', doseText: '12 units', times: ['22:00'] };
    await put(3, { ...old, startsTomorrow: false });
    expect(await doses()).toEqual(['22:00 Night insulin 12 units']);
  });

  it('FR-110: this app sends both, and an unanswered edit of the times still waits', async () => {
    const { put, doses } = await waiting();
    const r = await put(2, { times: ['21:00'], startsTomorrow: false, startsNow: false });
    expect(r.body.startsAt).toBe('2026-12-06T19:00:00.000Z');
    expect(await doses()).toEqual(['20:00 Insulin 10 units']);
  });

  it('FR-110: "Start everything now" starts it all, also with nothing else edited', async () => {
    const { owner, put, doses, advance } = await waiting();
    const r = await put(2, { doseText: '12 units', startsNow: true });
    expect(r.body).toMatchObject({ version: 3, startsAt: null });
    expect(await doses()).toEqual(['20:00 Insulin 12 units']);
    expect((await owner.req('GET', '/api/schedule/changes')).body[0]).toMatchObject({
      change: 'edit',
      fields: [],
    });
    advance(DAY);
    expect(await doses()).toEqual(['20:00 Insulin 12 units']);
  });

  it('FR-110: with nothing edited and no such choice, nothing is saved', async () => {
    const { put, doses } = await waiting();
    expect((await put(2, { doseText: '12 units' })).body.version).toBe(2);
    expect(await doses()).toEqual(['20:00 Insulin 10 units']);
  });

  it('FR-110: stopping an item with a waiting change stops it now', async () => {
    const { owner, item, doses, advance } = await waiting();
    expect((await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 2 })).status).toBe(
      200,
    );
    expect(await doses()).toEqual([]);
    advance(DAY);
    expect(await doses()).toEqual([]);
  });
});

describe('FR-147 / 003 FR-273 high-alert by more than the word insulin (IMP-287)', () => {
  async function chart(name: string, extra: object = {}) {
    const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00
    const { owner } = await setupCircle();
    const add = async (b: object) =>
      (await owner.req('POST', '/api/schedule', { kind: 'medicine', times: ['08:00'], ...b })).body;
    const item = await add({ name, ...extra });
    const plain = await add({ name: 'Vitamin D' });
    advance(70 * MIN); // 08:10
    const dose = async () =>
      (await today(owner)).find((d: { itemId: string }) => d.itemId === item.id);
    const all = async () => {
      const ds = [item, plain].map((i) => ({ itemId: i.id, at: '2026-12-06T03:00:00.000Z' }));
      return (await owner.req('POST', '/api/doses/all', { doses: ds })).status;
    };
    const put = (version: number, b: object) =>
      owner.req('PUT', `/api/schedule/${item.id}`, { version, name, times: ['08:00'], ...b });
    return { owner, item, dose, all, put, advance };
  }

  it('FR-273: a Medicine named Lantus is high-alert and never in Give all', async () => {
    const { item, dose, all } = await chart('Lantus');
    expect(item.highAlert).toBeNull(); // nobody set it: the name is enough
    expect(canGiveAll(await dose())).toBe(false);
    expect((await dose()).lastGiven).toBeNull(); // asked for, none given
    expect(await all()).toBe(400);
    expect((await dose()).record).toBeNull();
  });

  it('FR-273: the flag wins over the name, on and off', async () => {
    const off = await chart('Lantus', { highAlert: false });
    expect(canGiveAll(await off.dose())).toBe(true);
    expect((await off.dose()).lastGiven).toBeUndefined();
    expect(await off.all()).toBe(201);
  });

  it('FR-273: a ticked Medicine with any name is high-alert', async () => {
    const on = await chart('Warfarin', { highAlert: true });
    expect(canGiveAll(await on.dose())).toBe(false);
    expect(await on.all()).toBe(400);
  });

  it('FR-147: an edit, a rename and a stop carry it, and a change of it is logged', async () => {
    const { owner, item, put } = await chart('Warfarin', { highAlert: true });
    expect((await put(1, { doseText: '5 mg' })).body.highAlert).toBe(true);
    expect((await put(2, { name: 'Evening pill', doseText: '5 mg' })).body.highAlert).toBe(true);
    expect(
      (await put(3, { name: 'Evening pill', doseText: '5 mg', highAlert: false })).status,
    ).toBe(200);
    expect((await owner.req('GET', '/api/schedule/changes')).body[0].fields).toEqual([
      { field: 'highAlert', before: 'yes', after: 'no' },
    ]);
    await put(4, { name: 'Evening pill', doseText: '5 mg', highAlert: true });
    await owner.req('DELETE', `/api/schedule/${item.id}`, { version: 5 });
    const { results } = await env.DB.prepare(
      'SELECT version, change, high_alert FROM care_item_version WHERE item_id = ? ORDER BY version',
    )
      .bind(item.id)
      .all();
    expect(results.map((r) => r.high_alert)).toEqual([1, 1, 1, null, 1, 1]);
    const ex = (await owner.req('GET', '/api/export')).body.items[0].versions;
    expect(ex.at(-1)).toMatchObject({ change: 'stop', highAlert: true });
  });

  it('FR-147: an item from before the tick existed is covered, and stays so when renamed', async () => {
    const { put, dose, advance } = await chart('Lantus');
    const r = await put(1, { name: 'Night shot' });
    expect(r.body.highAlert).toBe(true);
    advance(DAY);
    expect(await dose()).toMatchObject({ name: 'Night shot', highAlert: true });
  });

  it('FR-147: a BP check takes no tick', async () => {
    const { owner } = await chart('Lantus');
    const bp = await owner.req('POST', '/api/schedule', {
      kind: 'bp',
      name: 'BP check',
      times: ['09:00'],
      highAlert: true,
    });
    expect(bp.body.highAlert).toBeNull();
  });
});
