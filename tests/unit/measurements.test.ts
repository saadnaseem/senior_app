import { describe, expect, it } from 'vitest';
import {
  bpProblems,
  bpUnusual,
  entryText,
  formatMl,
  formatNumber,
  reading,
  savedWords,
  urineProblem,
} from '../../src/shared/measurements';

describe('CK-41 measurement limits', () => {
  it('FR-301/FR-308: BP ranges, top above bottom, pulse optional', () => {
    expect(bpProblems(132, 84, 72)).toEqual({});
    expect(bpProblems(132, 84, null)).toEqual({});
    expect(bpProblems(120, 130, null)).toEqual({
      diastolic: 'The top number should be higher than the bottom one.',
    });
    const wrong = (...bp: Parameters<typeof bpProblems>) => Object.keys(bpProblems(...bp));
    expect(wrong(49, 30, null)).toEqual(['systolic']);
    expect(wrong(261, 80, null)).toEqual(['systolic']);
    expect(wrong(120, 29, null)).toEqual(['diastolic']);
    expect(wrong(120, 80, 29)).toEqual(['pulse']);
    expect(wrong(120, 80, 221)).toEqual(['pulse']);
    expect(wrong(120.5, 80, null)).toEqual(['systolic']);
  });

  it('FR-308: 400/300 gives both messages, and a wrong pulse its own', () => {
    expect(bpProblems(400, 300, null)).toEqual({
      systolic: 'Top number: 50 to 260.',
      diastolic: 'Bottom number: 30 to 160.',
    });
    expect(Object.keys(bpProblems(null, null, 5))).toEqual(['systolic', 'diastolic', 'pulse']);
  });

  it('FR-302/FR-308: urine 1–2000 mL whole numbers', () => {
    expect(urineProblem(250)).toBeNull();
    // FR-350 (IMP-228): refused for its half, so the message says whole numbers.
    expect(urineProblem(150.5)).toBe('Amount in mL: whole numbers, 1 to 2,000.');
    expect(bpProblems(120.5, 80, 70.5)).toEqual({
      systolic: 'Top number: whole numbers, 50 to 260.',
      pulse: 'Pulse: whole numbers, 30 to 220, or leave it empty.',
    });
    expect(urineProblem(0)).toBe('Amount in mL: whole numbers, 1 to 2,000.');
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

describe('CK-348 what the saved message names (IMP-274)', () => {
  it('FR-348: the numbers, the amount, or the name with its value', () => {
    expect(savedWords.bp(130, 85)).toBe('130/85');
    expect(savedWords.urine(300)).toBe('300 mL');
    expect(savedWords.urine(1250)).toBe('1,250 mL');
    expect(savedWords.custom('Blood sugar', 123, 'mg/dL')).toBe('Blood sugar 123 mg/dL');
    // An item with no unit has no value: its name says it all.
    expect(savedWords.custom('Walk', null, null)).toBe('Walk');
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

describe('FR-340 the BP alert limit (IMP-345)', () => {
  it('FR-340: a limit above the highest reading that can be entered is refused', async () => {
    const { bpLimitBody } = await import('../../src/shared/schemas');
    const ok = (b: unknown) => bpLimitBody.safeParse(b).success;
    expect(ok({ systolic: 260, diastolic: 160 })).toBe(true);
    expect(ok({ systolic: 261, diastolic: null })).toBe(false);
    expect(ok({ systolic: null, diastolic: 161 })).toBe(false);
    expect(ok({ systolic: 180, diastolic: null })).toBe(true);
    expect(ok({ systolic: null, diastolic: null })).toBe(true);
  });
});

describe('FR-1507 an emergency phone number (IMP-346)', () => {
  it('FR-1507: a tab or a line break is refused; spaces and + ( ) - . are fine', async () => {
    const { isPhone } = await import('../../src/shared/emergency');
    expect(isPhone('+92 (300) 123-4567')).toBe(true);
    expect(isPhone(' 911 ')).toBe(true);
    expect(isPhone('1\n2\n3')).toBe(false);
    expect(isPhone('1\t2 3')).toBe(false);
    expect(isPhone('12')).toBe(false);
  });
});
