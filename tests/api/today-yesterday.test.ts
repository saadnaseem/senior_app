// 003 FR-217 (improvements IMP-022): yesterday's doses still in the alert window stay on Today.
import { describe, expect, it } from 'vitest';
import { freezeClock, setupCircle } from './helpers';

const MIN = 60_000;

describe('CK-38 still open from yesterday', () => {
  it('FR-217: a 23:30 dose is on Today at 00:10, counted, and marking it records yesterday', async () => {
    // 6 Dec 23:00 in Karachi (UTC+5).
    const advance = freezeClock(Date.parse('2026-12-06T18:00:00Z'));
    const { owner } = await setupCircle();
    const item = (
      await owner.req('POST', '/api/schedule', {
        kind: 'insulin',
        name: 'Night insulin',
        times: ['23:30'],
      })
    ).body;
    advance(70 * MIN); // 7 Dec 00:10
    const t = (await owner.req('GET', '/api/today')).body;
    expect(t.date).toBe('2026-12-07');
    expect(t.yesterday.date).toBe('2026-12-06');
    expect(t.yesterday.doses).toHaveLength(1);
    expect(t.yesterday.doses[0]).toMatchObject({ name: 'Night insulin', state: 'overdue' });
    expect(t.band.tone).toBe('overdue');

    const r = await owner.req('POST', '/api/doses', {
      itemId: item.id,
      at: t.yesterday.doses[0].at,
      status: 'given',
    });
    expect(r.status).toBe(201);
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    expect(day.doses[0].record).toMatchObject({ status: 'given' });
    const after = (await owner.req('GET', '/api/today')).body;
    expect(after.yesterday.doses[0].state).toBe('given');
    expect(after.band.tone).not.toBe('overdue');

    // Past the 2-hour window it leaves Today.
    advance(2 * 60 * MIN);
    expect((await owner.req('GET', '/api/today')).body.yesterday).toBeNull();
  });
});
