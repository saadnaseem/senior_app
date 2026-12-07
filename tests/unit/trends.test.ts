import { describe, expect, it } from 'vitest';
import type { DaySummary } from '../../src/shared/history';
import { bpStats, dayShare, doseStats, niceTicks, urineStats } from '../../src/shared/trends';

const day = (date: string, d: Partial<DaySummary>): DaySummary => ({
  date,
  total: 0,
  given: 0,
  skipped: 0,
  notMarked: 0,
  urineTotalMl: 0,
  bpCount: 0,
  ...d,
});

describe('CK-91 trend maths', () => {
  it('FR-802: BP count and rounded averages', () => {
    expect(
      bpStats([
        { takenAt: 'a', systolic: 130, diastolic: 80, pulse: null },
        { takenAt: 'b', systolic: 141, diastolic: 85, pulse: 70 },
      ]),
    ).toEqual({ count: 2, systolic: 136, diastolic: 83 });
    expect(bpStats([])).toEqual({ count: 0, systolic: 0, diastolic: 0 });
  });

  it('FR-803: urine average counts only days with entries', () => {
    expect(
      urineStats([
        day('a', { urineTotalMl: 1200 }),
        day('b', {}),
        day('c', { urineTotalMl: 1500 }),
      ]),
    ).toEqual({ days: 2, averageMl: 1350 });
  });

  it('FR-804: doses due are given + skipped + not marked; share per day', () => {
    const days = [
      day('a', { total: 4, given: 3, notMarked: 1 }),
      day('b', { total: 4, given: 2, skipped: 1 }), // one still ahead today
      day('c', { total: 0 }),
    ];
    expect(doseStats(days)).toEqual({ given: 5, skipped: 1, notMarked: 1, due: 7, percent: 71 });
    expect(days.map(dayShare)).toEqual([0.75, 2 / 3, null]);
  });

  it('clean ticks', () => {
    expect(niceTicks(0, 1450, 3)).toEqual([0, 500, 1000, 1500]);
    expect(niceTicks(0, 100, 3)).toEqual([0, 50, 100]);
    expect(niceTicks(70, 154, 4)).toEqual([50, 75, 100, 125, 150, 175]);
  });
});
