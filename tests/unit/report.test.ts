import { describe, expect, it } from 'vitest';
import {
  dayCount,
  daysInRange,
  percent,
  rangeProblem,
  shortenedRange,
} from '../../src/shared/report';

describe('CK-101 report range', () => {
  const ok = (from: string, to: string) => rangeProblem(from, to, '2026-01-01', '2026-12-06');
  it('FR-901: any real range inside the chart, up to 366 days', () => {
    expect(ok('2026-11-07', '2026-12-06')).toBeNull();
    expect(ok('2026-12-06', '2026-12-06')).toBeNull();
    expect(ok('2026-01-01', '2026-12-06')).toBeNull();
  });
  it('FR-901: bad dates, reversed or too long ranges are invalid', () => {
    expect(ok('2026-02-30', '2026-03-01')).toBe('invalid_input');
    expect(ok('2026-12-06', '2026-12-01')).toBe('invalid_input');
    expect(rangeProblem('2025-01-01', '2026-01-02', '2024-01-01', '2026-12-06')).toBe(
      'invalid_input',
    );
    expect(ok('', '2026-12-06')).toBe('invalid_input');
  });
  it('FR-901: before the chart or after today is unknown', () => {
    expect(ok('2025-12-31', '2026-01-05')).toBe('day_unknown');
    expect(ok('2026-12-01', '2026-12-07')).toBe('day_unknown');
  });
  it('percent of given', () => {
    expect(percent(5, 7)).toBe(71);
    expect(percent(0, 0)).toBe(0);
  });
});

describe('IMP-003 report range length', () => {
  it('FR-902: counts both ends of the range', () => {
    expect(daysInRange('2026-12-07', '2026-12-07')).toBe(1);
    expect(daysInRange('2026-11-08', '2026-12-07')).toBe(30);
    expect(daysInRange('2027-02-27', '2027-03-01')).toBe(3);
    expect(dayCount(1)).toBe('1 day');
    expect(dayCount(30)).toBe('30 days');
  });
  it('FR-910: says when a range was cut at the chart start', () => {
    expect(shortenedRange('2026-11-08', '2026-12-07', '2026-12-07')).toEqual({
      start: '2026-12-07',
      days: 1,
      wanted: 30,
    });
    expect(shortenedRange('2026-11-08', '2026-12-07', '2026-11-01')).toBeNull();
    expect(shortenedRange('2026-12-07', '2026-12-07', '2026-12-07')).toBeNull();
  });
});

describe('CK-920 date errors name the field (IMP-020)', () => {
  it('FR-920: each problem is said under the date that has it', async () => {
    const { rangeFieldProblems } = await import('../../src/shared/report');
    const today = '2026-12-07';
    expect(rangeFieldProblems('2026-11-08', today, today)).toEqual({});
    expect(rangeFieldProblems('2026-11-08', '2026-12-08', today)).toEqual({
      to: "The To date can't be after today.",
    });
    expect(rangeFieldProblems('2026-12-05', '2026-12-01', today)).toEqual({
      from: 'Pick a From date on or before the To date.',
    });
    expect(rangeFieldProblems('2025-01-01', today, today)).toEqual({
      from: 'A report covers up to 366 days. Pick a later From date.',
    });
    expect(rangeFieldProblems('2026-02-30', '', today)).toEqual({
      from: 'Pick a real From date.',
      to: 'Pick a real To date.',
    });
    // Agrees with the server's check whenever it finds nothing.
    for (const [f, t] of [
      ['2026-11-08', today],
      ['2025-12-07', '2026-12-07'],
    ] as const) {
      expect(rangeFieldProblems(f, t, today)).toEqual({});
      expect(rangeProblem(f, t, '2025-01-01', today)).toBeNull();
    }
  });
});
