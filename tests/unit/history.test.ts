import { describe, expect, it } from 'vitest';
import { editableFrom, isEditable, summarize } from '../../src/shared/history';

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
