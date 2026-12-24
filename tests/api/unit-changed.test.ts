// 012 FR-1114 (IMP-214): a number is never saved under a unit the person did not see.
import { describe, expect, it } from 'vitest';
import { DAY, MIN, freezeClock, setupCircle } from './helpers';

const START = Date.parse('2026-12-06T02:00:00Z');
const iso = (t: number) => new Date(t).toISOString();

/** Weight in lb on the first day, in kg since the second. */
async function chart() {
  const advance = freezeClock(START);
  const { owner } = await setupCircle();
  const item = (
    await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Weight',
      unit: 'lb',
      range: [50, 500],
      times: [],
    })
  ).body;
  advance(DAY);
  const edit = await owner.req('PUT', `/api/schedule/${item.id}`, {
    version: item.version,
    name: 'Weight',
    unit: 'kg',
    range: [20, 300],
    times: [],
  });
  expect(edit.status).toBe(200);
  advance(MIN);
  const save = (body: object) =>
    owner.req('POST', '/api/measurements', { kind: 'custom', itemId: item.id, ...body });
  const entries = async (date: string) =>
    (await owner.req('GET', `/api/history/${date}`)).body.logs[0].entries.map(
      (e: { value: number; unit: string }) => [e.value, e.unit],
    );
  return { save, entries };
}

describe('012 FR-1114 the unit of the day', () => {
  it('FR-1114: a number typed in kg for a day in lb is refused with that unit, and nothing is saved', async () => {
    const { save, entries } = await chart();
    const before = iso(START + 60 * MIN);
    const r = await save({ value: 72, unit: 'kg', takenAt: before });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({ code: 'unit_changed', unit: 'lb', range: [50, 500] });
    expect(await entries('2026-12-06')).toEqual([]);
    // Checked and saved again under the unit of that day.
    expect((await save({ value: 159, unit: 'lb', takenAt: before })).status).toBe(201);
    expect(await entries('2026-12-06')).toEqual([[159, 'lb']]);
  });

  it('FR-1114: the unit in force is accepted, and a phone that sends none works as before', async () => {
    const { save, entries } = await chart();
    expect((await save({ value: 72, unit: 'kg' })).status).toBe(201);
    expect((await save({ value: 73 })).status).toBe(201);
    expect(await entries('2026-12-07')).toEqual([
      [72, 'kg'],
      [73, 'kg'],
    ]);
  });
});
