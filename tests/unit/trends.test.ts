import { describe, expect, it } from 'vitest';
import type { DaySummary } from '../../src/shared/history';
import {
  axisLabel,
  axisLabels,
  bpStats,
  dayShare,
  doseStats,
  niceTicks,
  urineLine,
  urineStats,
} from '../../src/shared/trends';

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
    ).toMatchObject({ count: 2, systolic: 136, diastolic: 83 });
    expect(bpStats([])).toMatchObject({ count: 0, systolic: 0, diastolic: 0 });
  });

  it('FR-803: urine average counts only days with entries', () => {
    expect(
      urineStats(
        [day('a', { urineTotalMl: 1200 }), day('b', {}), day('c', { urineTotalMl: 1500 })],
        'd',
      ),
    ).toMatchObject({ days: 2, averageMl: 1350 });
  });

  it("FR-803: today's running total is not in the daily average", () => {
    const days = [
      day('a', { urineTotalMl: 1200 }),
      day('b', { urineTotalMl: 1400 }),
      day('c', { urineTotalMl: 1600 }),
      day('d', { urineTotalMl: 200 }),
    ];
    expect(urineStats(days, 'd')).toEqual({
      days: 3,
      averageMl: 1400,
      medianMl: 1400,
      todayMl: 200,
    });
    expect(urineLine(days, 'd')).toBe(
      'Average 1,400 mL a day, over the 3 days with entries before today · median 1,400 mL · 200 mL so far today',
    );
    expect(urineLine(days.slice(0, 1), 'd')).toBe(
      'Average 1,200 mL a day, over the 1 day with entries',
    );
    expect(urineLine(days.slice(3), 'd')).toBe(
      '200 mL so far today. No earlier entries in this range',
    );
    expect(urineLine([day('d', {})], 'd')).toBeNull();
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

describe('CK-180 FR-840: compact axis labels', () => {
  it('FR-840: below 10,000 the usual format; from 10,000 shortened', () => {
    expect(axisLabel(2500)).toBe('2,500');
    expect(axisLabel(9999)).toBe('9,999');
    expect(axisLabel(10000)).toBe('10k');
    expect(axisLabel(12500)).toBe('12.5k');
    expect(axisLabel(-20000)).toBe('-20k');
    expect(axisLabel(999_999)).toBe('1M');
    expect(axisLabel(1_500_000)).toBe('1.5M');
    expect(axisLabel(0.5)).toBe('0.5');
  });
  it('FR-840: an axis never repeats a label', () => {
    const ticks = niceTicks(950_000, 1_050_000, 4);
    const labels = axisLabels(ticks);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((l) => l.length <= 7)).toBe(true);
    expect(axisLabels([0, 25_000, 50_000])).toEqual(['0', '25k', '50k']);
  });
});
