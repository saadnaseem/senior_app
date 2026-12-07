import { describe, expect, it } from 'vitest';
import { percent, rangeProblem } from '../../src/shared/report';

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
