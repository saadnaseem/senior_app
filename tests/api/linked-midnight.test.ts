import { describe, expect, it } from 'vitest';
import { MIN, freezeClock, setupCircle } from './helpers';

describe('CK-58 a late-evening check taken after midnight (IMP-036, IMP-040)', () => {
  it('004 FR-314: a 23:30 BP check links to a reading at 00:10; one 2 h 10 min late does not', async () => {
    // 17:00 in Karachi on 6 December.
    const advance = freezeClock(Date.parse('2026-12-06T12:00:00Z'));
    const { owner } = await setupCircle();
    const late = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP late', times: ['23:30'] })
    ).body;
    const early = (
      await owner.req('POST', '/api/schedule', { kind: 'bp', name: 'BP early', times: ['22:00'] })
    ).body;
    // 00:10 in Karachi on 7 December.
    advance(7 * 60 * MIN + 10 * MIN);
    const ok = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 80,
      dose: { itemId: late.id, at: '2026-12-06T18:30:00.000Z' },
    });
    expect(ok.status).toBe(201);
    const day = (await owner.req('GET', '/api/history/2026-12-06')).body;
    const dose = day.doses.find((d: { itemId: string }) => d.itemId === late.id);
    expect(dose.state).toBe('given');
    const tooLate = await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 80,
      dose: { itemId: early.id, at: '2026-12-06T17:00:00.000Z' },
    });
    expect(tooLate.status).toBe(404);
    expect(tooLate.body.error.code).toBe('dose_unknown');
  });

  it("010 FR-915: /api/me carries the server's time, so screens use Dad's clock", async () => {
    freezeClock(Date.parse('2026-12-06T19:10:00Z'));
    const { owner } = await setupCircle();
    expect((await owner.req('GET', '/api/me')).body.now).toBe('2026-12-06T19:10:00.000Z');
  });
});
