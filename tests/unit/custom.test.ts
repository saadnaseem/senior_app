import { describe, expect, it } from 'vitest';
import { entryText, valueProblem } from '../../src/shared/measurements';
import { seriesLine, seriesStats, type CustomSeries } from '../../src/shared/trends';

const series = (unit: string | null, values: (number | null)[]): CustomSeries => ({
  itemId: 'c1',
  name: 'Sugar',
  unit,
  points: values.map((value, i) => ({
    takenAt: `2026-12-06T0${i}:00:00.000Z`,
    value,
    note: null,
  })),
});

describe('CK-125 Other values', () => {
  it('FR-1104: a unit needs a finite number in range; no unit takes no number', () => {
    expect(valueProblem(5.6, 'mmol/L')).toBeNull();
    expect(valueProblem(-3, 'kg')).toBeNull();
    expect(valueProblem(null, 'kg')).toBe('Enter a number in kg.');
    expect(valueProblem(1_000_001, 'kg')).toBe('Enter -1,000,000 to 1,000,000 kg.');
    // 004 FR-350 (IMP-228): the item's own limits, however far off the number is.
    expect(valueProblem(99_999_999, 'mg/dL', [20, 600])).toBe('Enter 20 to 600 mg/dL.');
    expect(valueProblem(99_999_999, 'kg', [20, null])).toBe('Enter -1,000,000 to 1,000,000 kg.');
    expect(valueProblem(Number.NaN, 'kg')).toBe('Enter a number in kg.');
    expect(valueProblem(null, null)).toBeNull();
    expect(valueProblem(2, null)).not.toBeNull();
  });

  it('FR-1104: values show with their unit, decimals kept; no unit shows Done', () => {
    expect(entryText(5.6, 'mmol/L')).toBe('5.6 mmol/L');
    expect(entryText(1200, 'mL')).toBe('1,200 mL');
    expect(entryText(null, null)).toBe('Done');
    expect(entryText(-0.0001, 'kg')).toBe('0 kg');
    expect(entryText(-0.25, 'kg')).toBe('-0.25 kg');
  });

  it('FR-1108/FR-1109: count, average, lowest and highest', () => {
    expect(seriesStats(series('mg/dL', [100, 140, 121]))).toEqual({
      count: 3,
      numbers: 3,
      average: 120.33,
      median: 121,
      low: 100,
      high: 140,
    });
    expect(seriesLine(series('mg/dL', [100, 140, 121]))).toBe(
      '3 entries · average 120.33 mg/dL · median 121 mg/dL · lowest 100 mg/dL · highest 140 mg/dL',
    );
    expect(seriesLine(series('kg', [71.4]))).toBe('1 entry · average 71.4 kg');
    expect(seriesLine(series(null, [null, null]))).toBe('2 times done');
  });

  it('FR-1111: the summary never judges a value', () => {
    const text = seriesLine(series('mg/dL', [40, 400])).toLowerCase();
    for (const word of ['high ', 'low ', 'normal', 'abnormal']) expect(text).not.toContain(word);
  });
});

describe('FR-1112 valueProblem with limits', () => {
  it('FR-1112: inside, outside and one-sided', () => {
    expect(valueProblem(120, 'mg/dL', [20, 600])).toBeNull();
    expect(valueProblem(-5, 'mg/dL', [20, 600])).toBe('Enter 20 to 600 mg/dL.');
    expect(valueProblem(-1, 'kg', [0, null])).toBe('Enter 0 kg or more.');
    expect(valueProblem(9, 'kg', [null, 8])).toBe('Enter up to 8 kg.');
    expect(valueProblem(-5, 'mg/dL')).toBeNull();
  });
});

describe('FR-1115 a typed number', () => {
  it('FR-1115: "1,200" is never read as 1.2; a decimal comma still is', async () => {
    const { typedNumber } = await import('../../src/shared/measurements');
    expect(typedNumber('1,200')).toBeNaN();
    expect(typedNumber(' 12,345,678 ')).toBeNaN();
    expect(valueProblem(typedNumber('1,200'), 'mL')).toBe('Enter a number in mL.');
    expect(typedNumber('7,5')).toBe(7.5);
    expect(typedNumber('1,25')).toBe(1.25);
    expect(typedNumber('1200')).toBe(1200);
    expect(typedNumber('98.6')).toBe(98.6);
    expect(typedNumber('  ')).toBeNull();
    expect(typedNumber('abc')).toBeNaN();
    expect(typedNumber('1,2,3')).toBeNaN();
  });
});
