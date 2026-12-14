// 003 FR-275 (on time) and FR-276 (Give all), D-030.
import { describe, expect, it } from 'vitest';
import { canGiveAll, offerOnTime } from '../../src/shared/today';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// 07:00 in Karachi (UTC+5); the 8:00 AM slot is 02:00Z + 60 min.
const START = Date.parse('2026-12-06T02:00:00Z');
const EIGHT = '2026-12-06T03:00:00.000Z';

type D = {
  itemId: string;
  name: string;
  at: string;
  record: { id: string; by: string; status: string; givenAt: string | null } | null;
};

async function morning() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const add = (b: object) => c.owner.req('POST', '/api/schedule', b).then((r) => r.body);
  const a = await add({ kind: 'medicine', name: 'Amlodipine', doseText: '5 mg', times: ['08:00'] });
  const b = await add({ kind: 'medicine', name: 'Vitamin D', times: ['08:00'] });
  const w = await add({ kind: 'custom', name: 'Walk', times: ['08:00'] });
  const ins = await add({ kind: 'insulin', name: 'Morning insulin', times: ['08:00'] });
  const bp = await add({ kind: 'bp', name: 'BP check', times: ['08:00'] });
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  return { ...c, a, b, w, ins, bp, ayesha, advance };
}

const today = async (p: Phone) => (await p.req('GET', '/api/today')).body.doses as D[];
const ref = (...items: { id: string }[]) => items.map((i) => ({ itemId: i.id, at: EIGHT }));

describe('FR-276 Give all for one time', () => {
  it('FR-276: only medicines and plain Other items qualify; never insulin or a BP check', async () => {
    const { owner, advance } = await morning();
    advance(70 * MIN); // 8:10
    const ds = await today(owner);
    const ok = Object.fromEntries(ds.map((d) => [d.name, canGiveAll(d as never)]));
    expect(ok).toEqual({
      Amlodipine: true,
      'Vitamin D': true,
      Walk: true,
      'Morning insulin': false,
      'BP check': false,
    });
  });

  it('FR-276: one request marks each with its own record and its own Undo', async () => {
    const { owner, a, b, w, advance } = await morning();
    advance(70 * MIN);
    const r = await owner.req('POST', '/api/doses/all', { doses: ref(a, b, w) });
    expect(r.status).toBe(201);
    expect(r.body.alreadyMarked).toEqual([]);
    const ds = (await today(owner)).filter((d) => d.record);
    expect(ds.map((d) => d.name).sort()).toEqual(['Amlodipine', 'Vitamin D', 'Walk']);
    expect(new Set(ds.map((d) => d.record!.id)).size).toBe(3);
    // Undo one: the others stay given.
    const vit = ds.find((d) => d.name === 'Vitamin D')!;
    expect((await owner.req('POST', `/api/doses/${vit.record!.id}/undo`)).status).toBe(200);
    const after = await today(owner);
    expect(
      after
        .filter((d) => d.record)
        .map((d) => d.name)
        .sort(),
    ).toEqual(['Amlodipine', 'Walk']);
  });

  it('FR-276: insulin, a BP check or a dose given before is refused, nothing is written', async () => {
    const { owner, a, b, ins, bp, advance } = await morning();
    advance(70 * MIN);
    for (const bad of [ref(a, ins), ref(a, bp)]) {
      const r = await owner.req('POST', '/api/doses/all', { doses: bad });
      expect(r.status).toBe(400);
      expect(r.body.error.message).toBe('Mark these one by one.');
    }
    // Given, then undone: FR-258 asks first, so it is not in Give all.
    await owner.req('POST', '/api/doses', { itemId: b.id, at: EIGHT, status: 'given' });
    const vit = (await today(owner)).find((d) => d.name === 'Vitamin D')!;
    await owner.req('POST', `/api/doses/${vit.record!.id}/undo`);
    expect((await owner.req('POST', '/api/doses/all', { doses: ref(a, b) })).status).toBe(400);
    expect((await today(owner)).filter((d) => d.record)).toEqual([]);
  });

  it('FR-276: a dose someone else marked meanwhile stays theirs and is named', async () => {
    const { owner, ayesha, a, b, w, advance } = await morning();
    advance(70 * MIN);
    await ayesha.req('POST', '/api/doses', { itemId: b.id, at: EIGHT, status: 'given' });
    const r = await owner.req('POST', '/api/doses/all', { doses: ref(a, b, w) });
    expect(r.status).toBe(201);
    expect(r.body.alreadyMarked).toEqual([
      { itemId: b.id, name: 'Vitamin D', hhmm: '08:00', by: 'Ayesha', status: 'given' },
    ]);
    const vit = (await today(owner)).find((d) => d.name === 'Vitamin D')!;
    expect(vit.record!.by).toBe('Ayesha');
  });

  it('FR-276: "on time" gives them all at the dose time; mixed times and a future day are refused', async () => {
    const { owner, a, b, advance } = await morning();
    advance(100 * MIN); // 8:40
    const r = await owner.req('POST', '/api/doses/all', { doses: ref(a, b), givenAt: EIGHT });
    expect(r.status).toBe(201);
    expect(r.body.doses.map((d: D) => d.record!.givenAt)).toEqual([EIGHT, EIGHT]);
    const mixed = [
      { itemId: a.id, at: EIGHT },
      { itemId: b.id, at: '2026-12-06T04:00:00.000Z' },
    ];
    expect((await owner.req('POST', '/api/doses/all', { doses: mixed })).status).toBe(400);
    const tomorrow = ref(a, b).map((d) => ({ ...d, at: '2026-12-07T03:00:00.000Z' }));
    expect((await owner.req('POST', '/api/doses/all', { doses: tomorrow })).status).toBe(404);
  });
});

describe('FR-275 one-tap "on time"', () => {
  it('FR-275: offered from 15 minutes late; Given then On time moves it to the dose time', async () => {
    expect(offerOnTime(EIGHT, '2026-12-06T03:14:00Z')).toBe(false);
    expect(offerOnTime(EIGHT, '2026-12-06T03:15:00Z')).toBe(true);
    const { owner, a, advance } = await morning();
    advance(100 * MIN); // 8:40
    const g = await owner.req('POST', '/api/doses', { itemId: a.id, at: EIGHT, status: 'given' });
    expect(g.body.record.givenAt).toBe('2026-12-06T03:40:00.000Z');
    const fix = await owner.req('POST', `/api/doses/${g.body.record.id}/time`, { givenAt: EIGHT });
    expect(fix.status).toBe(200);
    expect(fix.body.record.givenAt).toBe(EIGHT);
    // From the late sheet: given on time in one write.
    const v = (await today(owner)).find((d) => d.name === 'Vitamin D')!;
    const r = await owner.req('POST', '/api/doses', {
      itemId: v.itemId,
      at: EIGHT,
      status: 'given',
      givenAt: EIGHT,
    });
    expect(r.body.record.givenAt).toBe(EIGHT);
  });
});
