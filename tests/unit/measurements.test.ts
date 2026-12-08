import { describe, expect, it } from 'vitest';
import {
  bpProblem,
  bpUnusual,
  entryText,
  formatMl,
  formatNumber,
  reading,
  urineProblem,
} from '../../src/shared/measurements';

describe('CK-41 measurement limits', () => {
  it('FR-301/FR-308: BP ranges, top above bottom, pulse optional', () => {
    expect(bpProblem(132, 84, 72)).toBeNull();
    expect(bpProblem(132, 84, null)).toBeNull();
    expect(bpProblem(120, 130, null)?.message).toBe(
      'The top number should be higher than the bottom one.',
    );
    expect(bpProblem(49, 30, null)?.field).toBe('systolic');
    expect(bpProblem(261, 80, null)?.field).toBe('systolic');
    expect(bpProblem(120, 29, null)?.field).toBe('diastolic');
    expect(bpProblem(120, 80, 29)?.field).toBe('pulse');
    expect(bpProblem(120, 80, 221)?.field).toBe('pulse');
    expect(bpProblem(120.5, 80, null)?.field).toBe('systolic');
  });

  it('FR-302/FR-308: urine 1–2000 mL whole numbers', () => {
    expect(urineProblem(250)).toBeNull();
    expect(urineProblem(0)).toBe('Amount in mL: 1 to 2000.');
    expect(urineProblem(2001)).not.toBeNull();
    expect(urineProblem(null)).not.toBeNull();
  });

  it('reading text', () => {
    expect(reading({ systolic: 132, diastolic: 84, pulse: 72 })).toBe('132/84 · pulse 72');
    expect(reading({ systolic: 132, diastolic: 84, pulse: null })).toBe('132/84');
  });
});

describe('CK-180 FR-332: one number format', () => {
  it('FR-332: thousands comma, up to 3 decimals, never -0', () => {
    expect(formatNumber(4250)).toBe('4,250');
    expect(formatNumber(999999.999)).toBe('999,999.999');
    expect(formatNumber(1200.5)).toBe('1,200.5');
    expect(formatNumber(0.12345)).toBe('0.123');
    expect(formatNumber(-0.0001)).toBe('0');
    expect(formatNumber(-12000)).toBe('-12,000');
  });
  it('FR-332: mL totals and Other values use it', () => {
    expect(formatMl(4250)).toBe('4,250 mL');
    expect(formatMl(200)).toBe('200 mL');
    expect(entryText(1200, 'kg')).toBe('1,200 kg');
  });
});

describe('CK-334 far-from-usual BP asks to be checked (IMP-054)', () => {
  it('FR-334: usual readings save at once; far ones ask first', () => {
    expect(bpUnusual(132, 84, 72)).toBe(false);
    expect(bpUnusual(199, 119, 149)).toBe(false);
    expect(bpUnusual(81, 46, 41)).toBe(false);
    expect(bpUnusual(200, 90, null)).toBe(true);
    expect(bpUnusual(80, 50, null)).toBe(true);
    expect(bpUnusual(140, 120, null)).toBe(true);
    expect(bpUnusual(120, 45, null)).toBe(true);
    expect(bpUnusual(120, 80, 150)).toBe(true);
    expect(bpUnusual(120, 80, 40)).toBe(true);
    expect(bpUnusual(null, 80, null)).toBe(false);
  });
});
