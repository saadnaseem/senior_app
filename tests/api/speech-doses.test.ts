import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

// The clock starts at 5:00 PM in Karachi.
const blank = { item: '', amount: '', unit: '', top: '', bottom: '', pulse: '', time: '' };
const said = { slot: '', time: '', action: 'given' };

describe('017 Speak: doses', () => {
  let owner: Phone;
  let token: string;
  let calls: string[];
  let tick: (ms: number) => void;
  let n = 0;
  const hear = async (text: string, answer: object) => {
    calls = [];
    owner.env = {
      ...env,
      AI: {
        run: async (_: string, input: unknown) => {
          calls.push(JSON.stringify(input));
          return { response: { readings: [], doses: [], notSaved: [], ...answer } };
        },
      } as unknown as Ai,
    };
    const r = await owner.req('POST', '/api/speech/read', { text });
    expect(r.status).toBe(200);
    return r.body;
  };
  const add = async (body: object) => {
    const r = await owner.req('POST', '/api/schedule', { startNow: true, ...body });
    expect(r.status).toBe(201);
    return r.body;
  };
  const save = (entries: object[], requestId = `request-${++n}-dose`) =>
    owner.req('POST', '/api/speech/save', { requestId, entries });
  const entryOf = (d: Record<string, unknown>) => ({
    ...d,
    kind: 'dose',
    confirmed: d.checkId,
  });
  const doses = async () =>
    (await owner.req('GET', '/api/today')).body.doses as {
      name: string;
      state: string;
      record: { id: string; voice?: boolean; reading?: string } | null;
    }[];
  const state = async (name: string) => (await doses()).find((d) => d.name === name)!;

  beforeEach(async () => {
    tick = freezeClock();
    ({ owner, token } = await setupCircle());
    owner.env = { ...env, AI: {} as Ai };
    await owner.req('POST', '/api/circle/speech', { on: true });
    await add({ kind: 'insulin', name: 'Lantus', doseText: '10 units', times: ['17:10'] });
    await add({ kind: 'medicine', name: 'Metformin', times: ['17:10'] });
    await add({ kind: 'bp', name: 'BP check', times: ['17:10'] });
    tick(15 * MIN);
  });

  it('FR-1740, FR-1747: "insulin was given" ticks it on Today, by voice, only after Save', async () => {
    const r = await hear('Insulin was given', { doses: [{ ...said, item: 'insulin' }] });
    expect(r.doses).toMatchObject([{ name: 'Lantus', action: 'given', check: null }]);
    expect((await state('Lantus')).record).toBeNull();
    // FR-1721: names only.
    expect(calls[0]).toContain('- Lantus');
    for (const secret of ['10 units', '17:10', 'Omar']) expect(calls[0]).not.toContain(secret);

    const body = [entryOf(r.doses[0])];
    expect((await save(body, 'same-request-1')).status).toBe(201);
    expect((await save(body, 'same-request-1')).body.again).toBe(true);
    expect(await state('Lantus')).toMatchObject({ state: 'given', record: { voice: true } });
    expect((await owner.req('GET', '/api/history/activity')).text).toContain('Omar, by voice');
    expect((await owner.req('GET', '/api/history/2026-12-06')).text).toContain('"voice":true');
  });

  it('FR-1744: and off again; skip', async () => {
    let r = await hear('Insulin given', { doses: [{ ...said, item: 'insulin' }] });
    await save([entryOf(r.doses[0])]);
    r = await hear('Undo the insulin', { doses: [{ ...said, item: 'insulin', action: 'undo' }] });
    expect(r.doses).toMatchObject([{ name: 'Lantus', action: 'undo' }]);
    expect((await save([entryOf(r.doses[0])])).status).toBe(201);
    expect((await state('Lantus')).record).toBeNull();
    expect((await save([entryOf(r.doses[0])])).body.error.code).toBe('record_gone');
    r = await hear('Skip metformin', {
      doses: [{ ...said, item: 'Metformin', action: 'skipped' }],
    });
    expect((await save([entryOf(r.doses[0])])).status).toBe(201);
    expect((await state('Metformin')).state).toBe('skipped');
  });

  it('FR-1743, FR-1747: marked by someone else before Save: nothing is saved, and it says who', async () => {
    const r = await hear('Insulin and metformin given', {
      doses: [
        { ...said, item: 'insulin' },
        { ...said, item: 'Metformin' },
      ],
    });
    const sister = new Phone('203.0.113.9');
    await joinAs(sister, token, { newName: 'Ayesha' });
    const lantus = r.doses[0];
    await sister.req('POST', '/api/doses', {
      itemId: lantus.itemId,
      at: lantus.at,
      status: 'given',
    });
    const res = await save(r.doses.map(entryOf).reverse());
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'dose_taken', index: 1, by: 'Ayesha' });
    expect((await state('Metformin')).record).toBeNull();
    const again = await hear('Insulin was given', { doses: [{ ...said, item: 'insulin' }] });
    expect(again.already[0]).toContain('Lantus 5:10 PM: given by Ayesha');
  });

  it('FR-1746: a spoken blood pressure ticks its check; undoing the check removes it', async () => {
    const r = await hear('Blood pressure 130 over 85', {
      readings: [{ ...blank, kind: 'bp', top: '130', bottom: '85' }],
    });
    const { itemId, at } = r.drafts[0].dose;
    const bp = {
      kind: 'bp',
      systolic: 130,
      diastolic: 85,
      pulse: null,
      takenAt: r.drafts[0].takenAt,
      dose: { itemId, at },
    };
    expect((await save([bp])).status).toBe(201);
    const d = await state('BP check');
    expect(d).toMatchObject({ state: 'given', record: { reading: '130/85' } });
    expect((await save([bp])).body.error.code).toBe('dose_taken');
    await owner.req('POST', `/api/doses/${d.record!.id}/undo`);
    expect((await owner.req('GET', '/api/today')).body.bp).toEqual([]);
  });

  it('FR-1742: an as-needed medicine asks when it is too soon, and the server checks again', async () => {
    await add({
      kind: 'medicine',
      name: 'Panadol',
      times: [],
      asNeeded: { gapHours: 4, maxPerDay: null },
    });
    const answer = { doses: [{ ...said, item: 'Panadol' }] };
    let r = await hear('I gave Panadol', answer);
    expect(r.doses[0]).toMatchObject({ name: 'Panadol', at: null, check: null });
    expect((await save([entryOf(r.doses[0])])).status).toBe(201);
    r = await hear('I gave Panadol', answer);
    expect(r.doses[0].check).toContain('Omar gave it at 5:15 PM. At least 4 hours apart');
    const refused = await save([{ ...entryOf(r.doses[0]), confirmed: undefined }]);
    expect(refused.body.error.code).toBe('as_needed_check');
    // Given on another phone after the question was answered: asked again, about that dose.
    tick(MIN);
    await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: r.doses[0].itemId,
      value: null,
      confirmed: true,
    });
    const stale = await save([entryOf(r.doses[0])]);
    expect(stale.body.error).toMatchObject({ code: 'as_needed_check', index: 0 });
    const yes = { ...entryOf(r.doses[0]), confirmed: stale.body.error.checkId };
    expect((await save([yes])).status).toBe(201);
  });

  it('FR-1747: a dose twice in one Save, or a dose of tomorrow, is refused', async () => {
    const r = await hear('Insulin given', { doses: [{ ...said, item: 'insulin' }] });
    const e = entryOf(r.doses[0]);
    expect((await save([e, e])).status).toBe(400);
    const next = new Date(Date.parse(r.doses[0].at) + 86_400_000).toISOString();
    expect((await save([{ ...e, at: next }])).body.error.code).toBe('dose_unknown');
    expect((await state('Lantus')).record).toBeNull();
  });
});
