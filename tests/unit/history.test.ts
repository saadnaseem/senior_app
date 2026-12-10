import { describe, expect, it } from 'vitest';
import { doseLine, editableFrom, isEditable, summarize } from '../../src/shared/history';

describe('CK-81 history rules', () => {
  it('FR-707: today and the 30 days before can be corrected', () => {
    expect(editableFrom('2026-12-31')).toBe('2026-12-01');
    expect(editableFrom('2027-03-01')).toBe('2027-01-30');
    expect(isEditable('2026-12-01', '2026-12-31')).toBe(true);
    expect(isEditable('2026-11-30', '2026-12-31')).toBe(false);
    expect(isEditable('2027-01-01', '2026-12-31')).toBe(false);
  });

  it('FR-702: counts given, skipped and not marked; only overdue doses count as not marked', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    const s = summarize(
      '2026-12-06',
      [
        { at: '2026-12-06T03:00:00Z', record: { status: 'given' } },
        { at: '2026-12-06T04:00:00Z', record: { status: 'skipped' } },
        { at: '2026-12-06T05:00:00Z', record: null },
        { at: '2026-12-06T11:45:00Z', record: null }, // due, not yet overdue
        { at: '2026-12-06T15:00:00Z', record: null }, // later today
      ],
      [
        { kind: 'urine', volumeMl: 250 },
        { kind: 'urine', volumeMl: 300 },
        { kind: 'bp', volumeMl: null },
      ],
      now,
    );
    expect(s).toEqual({
      date: '2026-12-06',
      total: 5,
      given: 1,
      skipped: 1,
      notMarked: 1,
      urineTotalMl: 550,
      bpCount: 1,
    });
  });
});

describe('CK-720 go to a day (IMP-016)', () => {
  it('FR-720: only chart days open; anything else says why', async () => {
    const { jumpProblem } = await import('../../src/shared/history');
    const start = '2026-11-01';
    const today = '2026-12-07';
    expect(jumpProblem('2026-11-01', start, today)).toBeNull();
    expect(jumpProblem('2026-12-07', start, today)).toBeNull();
    expect(jumpProblem('2026-10-31', start, today)).toBe('before_start');
    expect(jumpProblem('2026-12-08', start, today)).toBe('future');
    expect(jumpProblem('', start, today)).toBe('empty');
    expect(jumpProblem('2026-02-30', start, today)).toBe('empty');
  });
});

describe('CK-723 one dose count for History and Trends (IMP-071)', () => {
  const day = (total: number, given: number, skipped: number, notMarked: number) => ({
    total,
    given,
    skipped,
    notMarked,
  });
  it('FR-723: due is given + skipped + not marked; the rest of today is "to come" (IMP-116)', () => {
    expect(doseLine(day(0, 0, 0, 0))).toBe('No doses');
    expect(doseLine(day(13, 0, 0, 0))).toBe('13 doses, none due yet');
    expect(doseLine(day(13, 2, 1, 1))).toBe('13 doses: 2 given, 9 to come');
    expect(doseLine(day(4, 3, 1, 0))).toBe('4 doses: 3 given');
    expect(doseLine(day(1, 1, 0, 0))).toBe('1 dose: 1 given');
  });
});
