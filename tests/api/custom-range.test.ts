// 012 FR-1112 (improvements IMP-007): limits on an Other item's numbers.
import { describe, expect, it } from 'vitest';
import { freezeClock, setupCircle } from './helpers';

async function chart() {
  freezeClock(Date.parse('2026-12-06T02:00:00Z'));
  const c = await setupCircle();
  return c;
}

describe('CK-127 limits on Other items', () => {
  it('FR-1112: Blood sugar 20 to 600 refuses -5 and 15 and keeps 120', async () => {
    const { owner } = await chart();
    const sugar = await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Blood sugar',
      unit: 'mg/dL',
      range: [20, 600],
      times: [],
    });
    expect(sugar.status).toBe(201);
    expect(sugar.body.range).toEqual([20, 600]);
    for (const value of [-5, 15, 601]) {
      const r = await owner.req('POST', '/api/measurements', {
        kind: 'custom',
        itemId: sugar.body.id,
        value,
      });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatchObject({
        code: 'invalid_input',
        fields: ['value'],
        message: 'Enter 20 to 600 mg/dL.',
      });
    }
    const ok = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: sugar.body.id,
      value: 120,
    });
    expect(ok.status).toBe(201);
    // An edit is held to the same limits (004 FR-313).
    const edit = await owner.req('PUT', `/api/measurements/${ok.body.id}`, {
      kind: 'custom',
      itemId: sugar.body.id,
      value: 1200,
    });
    expect(edit.body.error.message).toBe('Enter 20 to 600 mg/dL.');
    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.logs[0]).toMatchObject({ name: 'Blood sugar', range: [20, 600] });
  });

  it('FR-1112: one-sided limits, bad limits refused, and a change shows as "limits"', async () => {
    const { owner } = await chart();
    const bad = await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Weight',
      unit: 'kg',
      range: [100, 50],
      times: [],
    });
    expect(bad.body.error).toMatchObject({ code: 'invalid_input', fields: ['range'] });
    const w = (
      await owner.req('POST', '/api/schedule', {
        kind: 'custom',
        name: 'Weight',
        unit: 'kg',
        range: [0, null],
        times: [],
      })
    ).body;
    const neg = await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: w.id,
      value: -1,
    });
    expect(neg.body.error.message).toBe('Enter 0 kg or more.');
    const edited = await owner.req('PUT', `/api/schedule/${w.id}`, {
      version: w.version,
      name: 'Weight',
      unit: 'kg',
      range: [0, 250],
      times: [],
    });
    expect(edited.status).toBe(200);
    const changes = (await owner.req('GET', '/api/schedule/changes')).body;
    expect(changes[0].fields).toEqual([{ field: 'range', before: '0 or more', after: '0 to 250' }]);
    // Items with no unit have no limits.
    const walk = (
      await owner.req('POST', '/api/schedule', {
        kind: 'custom',
        name: 'Walk',
        range: [1, 2],
        times: [],
      })
    ).body;
    expect(walk.range).toBeNull();
  });
});
