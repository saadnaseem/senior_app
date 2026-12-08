// 004 FR-312 (Undo a Remove) and FR-313 (Edit), improvements IMP-005.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Phone, freezeClock, joinAs, setupCircle } from './helpers';

const MIN = 60_000;

async function circle() {
  // 07:00 in Karachi.
  const advance = freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  return { ...c, ayesha, advance };
}

type Log = { kind: string; action: string; value: string; was?: string; by: string }[];
const dayLog = async (p: Phone) => {
  const date = (await p.req('GET', '/api/today')).body.date as string;
  return (await p.req('GET', `/api/history/${date}`)).body.log as Log;
};

describe('CK-45 undo and edit of readings', () => {
  it('FR-312: Undo puts the same entry back once, recorded by whoever undid it', async () => {
    const { owner, ayesha, advance } = await circle();
    const m = (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 350 })).body;
    advance(5 * MIN);
    expect((await owner.req('POST', `/api/measurements/${m.id}/restore`)).body.error.code).toBe(
      'measurement_live',
    );
    await owner.req('DELETE', `/api/measurements/${m.id}`);
    const back = await ayesha.req('POST', `/api/measurements/${m.id}/restore`);
    expect(back.status).toBe(201);
    expect(back.body).toMatchObject({
      kind: 'urine',
      volumeMl: 350,
      takenAt: m.takenAt,
      by: 'Ayesha',
    });
    expect(back.body.id).not.toBe(m.id);
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.urineTotalMl).toBe(350);
    // A second Undo (another phone, or a double tap) puts nothing more back.
    expect((await owner.req('POST', `/api/measurements/${m.id}/restore`)).body.error.code).toBe(
      'measurement_restored',
    );
    expect((await owner.req('GET', '/api/today')).body.urine).toHaveLength(1);
    const log = await dayLog(owner);
    expect(log.map((e) => [e.action, e.value, e.by])).toEqual([
      ['added', '350 mL', 'Omar'],
      ['removed', '350 mL', 'Omar'],
      ['restored', '350 mL', 'Ayesha'],
    ]);
  });

  it('FR-312: Undo completes the BP check again, unless someone else gave it meanwhile', async () => {
    const { owner, ayesha, advance } = await circle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const r = (
      await owner.req('POST', '/api/measurements', {
        kind: 'bp',
        systolic: 140,
        diastolic: 90,
        dose: { itemId: item.id, at: dose.at },
      })
    ).body;
    await owner.req('DELETE', `/api/measurements/${r.id}`);
    expect((await owner.req('GET', '/api/today')).body.doses[0].state).toBe('due');
    await owner.req('POST', `/api/measurements/${r.id}/restore`);
    expect((await owner.req('GET', '/api/today')).body.doses[0]).toMatchObject({
      state: 'given',
      record: { reading: '140/90' },
    });

    // Remove again; Ayesha records the check; Undo is refused and nothing comes back.
    const live = (await owner.req('GET', '/api/today')).body.bp[0];
    await owner.req('DELETE', `/api/measurements/${live.id}`);
    await ayesha.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 120,
      diastolic: 80,
      dose: { itemId: item.id, at: dose.at },
    });
    const no = await owner.req('POST', `/api/measurements/${live.id}/restore`);
    expect(no.body.error).toMatchObject({ code: 'dose_taken', by: 'Ayesha' });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.bp.map((m: { systolic: number }) => m.systolic)).toEqual([120]);
  });

  it('FR-313: Edit replaces the entry in one step and logs one "changed" line', async () => {
    const { owner, ayesha, advance } = await circle();
    const m = (
      await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 121, diastolic: 81 })
    ).body;
    advance(2 * MIN);
    const r = await ayesha.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'bp',
      systolic: 131,
      diastolic: 82,
      pulse: 70,
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      systolic: 131,
      diastolic: 82,
      pulse: 70,
      takenAt: m.takenAt,
      by: 'Ayesha',
    });
    const bp = (await owner.req('GET', '/api/today')).body.bp;
    expect(bp.map((x: { systolic: number }) => x.systolic)).toEqual([131]);
    const log = await dayLog(owner);
    expect(log.map((e) => [e.action, e.value, e.was, e.by])).toEqual([
      ['added', '121/81', undefined, 'Omar'],
      ['changed', '131/82 · pulse 70', '121/81', 'Ayesha'],
    ]);
    // The old entry is kept, removed; editing it again is refused, and so is Undo.
    const old = await env.DB.prepare('SELECT removed_by FROM measurement WHERE id = ?')
      .bind(m.id)
      .first<{ removed_by: string }>();
    expect(old?.removed_by).toBeTruthy();
    expect(
      (
        await owner.req('PUT', `/api/measurements/${m.id}`, {
          kind: 'bp',
          systolic: 1,
          diastolic: 1,
        })
      ).body.error.code,
    ).toBe('measurement_gone');
    expect((await owner.req('POST', `/api/measurements/${m.id}/restore`)).body.error.code).toBe(
      'measurement_restored',
    );
  });

  it('FR-313: refused values and a different kind change nothing', async () => {
    const { owner } = await circle();
    const m = (await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 300 })).body;
    const zero = await owner.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'urine',
      volumeMl: 0,
    });
    expect(zero.body.error).toMatchObject({ code: 'invalid_input', fields: ['volumeMl'] });
    const kind = await owner.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'bp',
      systolic: 120,
      diastolic: 80,
    });
    expect(kind.body.error.code).toBe('invalid_input');
    const future = await owner.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'urine',
      volumeMl: 200,
      takenAt: new Date(Date.parse('2026-12-06T02:00:00Z') + 60 * MIN).toISOString(),
    });
    expect(future.body.error).toMatchObject({ code: 'invalid_input', fields: ['takenAt'] });
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.urine.map((x: { id: string; volumeMl: number }) => [x.id, x.volumeMl])).toEqual([
      [m.id, 300],
    ]);
  });

  it('FR-313: editing a BP check reading keeps the check given, with the new numbers', async () => {
    const { owner, advance } = await circle();
    const item = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP check', times: ['08:00'] })
    ).body;
    advance(65 * MIN);
    const dose = (await owner.req('GET', '/api/today')).body.doses[0];
    const r = (
      await owner.req('POST', '/api/measurements', {
        kind: 'bp',
        systolic: 140,
        diastolic: 90,
        dose: { itemId: item.id, at: dose.at },
      })
    ).body;
    const e = await owner.req('PUT', `/api/measurements/${r.id}`, {
      kind: 'bp',
      systolic: 141,
      diastolic: 91,
    });
    expect(e.status).toBe(200);
    expect((await owner.req('GET', '/api/today')).body.doses[0]).toMatchObject({
      state: 'given',
      record: { reading: '141/91' },
    });
  });

  it('FR-313: an Other entry keeps its unit and its note can change', async () => {
    const { owner } = await circle();
    const sugar = (
      await owner.req('POST', '/api/schedule', {
        kind: 'custom',
        name: 'Blood sugar',
        unit: 'mg/dL',
        times: [],
      })
    ).body;
    const m = (
      await owner.req('POST', '/api/measurements', { kind: 'custom', itemId: sugar.id, value: 15 })
    ).body;
    const e = await owner.req('PUT', `/api/measurements/${m.id}`, {
      kind: 'custom',
      itemId: sugar.id,
      value: 150,
      note: 'after lunch',
    });
    expect(e.status).toBe(200);
    expect(e.body).toMatchObject({
      value: 150,
      unit: 'mg/dL',
      note: 'after lunch',
      name: 'Blood sugar',
    });
    const log = await dayLog(owner);
    expect(log.at(-1)).toMatchObject({
      action: 'changed',
      was: 'Blood sugar: 15 mg/dL',
      value: 'Blood sugar: 150 mg/dL (“after lunch”)',
    });
  });
});
