// 004 FR-347 (IMP-247): one entry per open reading sheet, however often its save is tried.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const RID = 'b2f0c0de-0000-4000-8000-000000000001';
const BP = { kind: 'bp', systolic: 130, diastolic: 85, takenAt: '2026-12-06T02:00:00.000Z' };

async function circle() {
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z')); // 07:00 in Karachi
  const c = await setupCircle();
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  const post = (body: object, p = c.owner) =>
    p.req('POST', '/api/measurements', { requestId: RID, ...body });
  const today = async () => (await c.owner.req('GET', '/api/today')).body;
  const add = async (body: object) => (await c.owner.req('POST', '/api/schedule', body)).body;
  return { ...c, ayesha, advance, post, today, add };
}
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;

describe('CK-347 a reading tried again is one entry', () => {
  it('FR-301: the same requestId twice saves one entry and returns it both times', async () => {
    const { post, advance, today } = await circle();
    const a = await post(BP);
    advance(2 * MIN);
    const b = await post(BP);
    expect([a.status, b.status]).toEqual([201, 200]);
    expect(b.body).toEqual(a.body);
    expect((await today()).bp).toHaveLength(1);
    // Without a time, the first try's time stands.
    const u = await post({ kind: 'urine', volumeMl: 300, requestId: `${RID}-u` });
    advance(MIN);
    const u2 = await post({ kind: 'urine', volumeMl: 300, requestId: `${RID}-u` });
    expect(u2.body).toEqual(u.body);
    expect((await today()).urineTotalMl).toBe(300);
  });

  it('FR-347: two identical requests at once give one entry, for every kind', async () => {
    const { post, add } = await circle();
    const sugar = await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    const pill = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 3 },
    });
    for (const body of [
      BP,
      { kind: 'urine', volumeMl: 200, requestId: `${RID}-u` },
      { kind: 'custom', itemId: sugar.id, value: 120, requestId: `${RID}-s` },
      // 013 FR-1306: the check does not count the sheet's own first try.
      { kind: 'custom', itemId: pill.id, value: null, requestId: `${RID}-p` },
    ]) {
      const r = await Promise.all([post(body), post(body), post(body)]);
      expect(r.map((x) => x.status).sort()).toEqual([200, 200, 201]);
      expect(new Set(r.map((x) => x.body.id)).size).toBe(1);
    }
    expect([await count('measurement'), await count('custom_entry')]).toEqual([2, 2]);
  });

  it('FR-347: an as-needed dose tried again is not "too soon after" itself', async () => {
    const { post, add, advance } = await circle();
    const pill = await add({
      kind: 'medicine',
      name: 'Paracetamol',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: 1 },
    });
    const body = { kind: 'custom', itemId: pill.id, value: null };
    expect((await post(body)).status).toBe(201);
    advance(MIN);
    expect((await post(body)).status).toBe(200);
    // Another sheet is another dose, and is asked about.
    const other = await post({ ...body, requestId: `${RID}-2` });
    expect(other.body.error.code).toBe('as_needed_check');
    expect(await count('custom_entry')).toBe(1);
  });

  it('FR-347: a try with changed values replaces the entry and is never dropped', async () => {
    const { post, advance, today, owner } = await circle();
    const a = await post(BP);
    advance(MIN);
    const b = await post({ ...BP, systolic: 135, note: 'left arm' });
    expect(b.status).toBe(200);
    expect(b.body).toMatchObject({ systolic: 135, diastolic: 85, note: 'left arm' });
    expect(b.body.id).not.toBe(a.body.id);
    // The changed try timed out too: tried again it is the same entry; changed back, it changes back.
    expect((await post({ ...BP, systolic: 135, note: 'left arm' })).body).toEqual(b.body);
    advance(MIN);
    const c = await post(BP);
    expect(c.body.systolic).toBe(130);
    expect((await today()).bp.map((m: { systolic: number }) => m.systolic)).toEqual([130]);
    const log = (await owner.req('GET', '/api/history/2026-12-06')).body.log;
    expect(log.map((e: { action: string; value: string }) => [e.action, e.value])).toEqual([
      ['added', '130/85'],
      ['changed', '135/85 (“left arm”)'],
      ['changed', '130/85'],
    ]);
  });

  it('FR-347: two changed tries at once leave one entry with the new value', async () => {
    const { post, advance, today } = await circle();
    await post(BP);
    advance(MIN);
    const r = await Promise.all([1, 2].map(() => post({ ...BP, systolic: 135 })));
    expect(r.map((x) => [x.status, x.body.systolic])).toEqual([
      [200, 135],
      [200, 135],
    ]);
    expect((await today()).bp).toHaveLength(1);
  });

  it('FR-347: a BP check stays given once, with the numbers of the last try', async () => {
    const { post, add, advance, today } = await circle();
    const item = await add({ kind: 'bp', name: 'BP check', times: ['08:00'] });
    advance(65 * MIN);
    const dose = { itemId: item.id, at: (await today()).doses[0].at };
    const body = { ...BP, takenAt: '2026-12-06T03:05:00.000Z', dose };
    expect((await post(body)).status).toBe(201);
    expect((await post(body)).status).toBe(200);
    expect((await post({ ...body, systolic: 140 })).status).toBe(200);
    expect((await today()).doses[0]).toMatchObject({
      state: 'given',
      record: { reading: '140/85' },
    });
  });

  it('FR-347: an entry removed or changed by someone else is not brought back unseen', async () => {
    const { post, ayesha } = await circle();
    const a = await post(BP);
    const edit = await ayesha.req('PUT', `/api/measurements/${a.body.id}`, {
      ...BP,
      systolic: 150,
    });
    // Mine was saved, and is now what Ayesha made of it.
    expect((await post(BP)).body).toEqual(edit.body);
    expect((await post({ ...BP, systolic: 135 })).body.error.code).toBe('measurement_restored');
    await ayesha.req('DELETE', `/api/measurements/${edit.body.id}`);
    expect((await post(BP)).body.error.code).toBe('measurement_gone');
    expect(await count('measurement')).toBe(2);
  });

  it('FR-347: an id belongs to one member and one kind; without one nothing changes', async () => {
    const { post, ayesha, owner, today } = await circle();
    await post(BP);
    expect((await post(BP, ayesha)).status).toBe(201);
    expect((await post({ kind: 'urine', volumeMl: 200 })).body.error).toMatchObject({
      code: 'invalid_input',
      fields: ['requestId'],
    });
    expect((await post({ ...BP, requestId: 'short' })).status).toBe(400);
    for (let i = 0; i < 2; i++)
      expect((await owner.req('POST', '/api/measurements', BP)).status).toBe(201);
    expect((await today()).bp).toHaveLength(4);
  });

  it('FR-308: the server names every wrong BP field', async () => {
    const { post } = await circle();
    const r = await post({ ...BP, systolic: 400, diastolic: 300 });
    expect(r.body.error).toMatchObject({
      code: 'invalid_input',
      fields: ['systolic', 'diastolic'],
      message: 'Top number: 50 to 260. Bottom number: 30 to 160.',
    });
  });
});
