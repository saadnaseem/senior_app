import { describe, expect, it } from 'vitest';
import { band, doseState, type Dose } from '../../src/shared/today';

const AT = Date.parse('2026-12-06T03:00:00Z'); // 08:00 in Karachi
const MIN = 60_000;
const dose = (state: Dose['state'], name = 'Insulin', hhmm = '08:00'): Dose => ({
  itemId: name,
  kind: 'insulin',
  name,
  doseText: null,
  usualBy: null,
  hhmm,
  at: '',
  state,
  record: null,
});

describe('CK-31 today rules', () => {
  it('FR-202: later → due at its time → overdue 30 minutes later', () => {
    expect(doseState(AT, null, AT - MIN)).toBe('later');
    expect(doseState(AT, null, AT)).toBe('due');
    expect(doseState(AT, null, AT + 29 * MIN)).toBe('due');
    expect(doseState(AT, null, AT + 30 * MIN)).toBe('overdue');
    expect(doseState(AT, { status: 'given' }, AT + 90 * MIN)).toBe('given');
    expect(doseState(AT, { status: 'skipped' }, AT - MIN)).toBe('skipped');
  });

  it('FR-207: overdue beats due beats done', () => {
    expect(band([dose('given'), dose('due', 'Morning pills'), dose('overdue')])).toMatchObject({
      tone: 'overdue',
      headline: 'Insulin 8:00 AM is overdue',
    });
    expect(band([dose('given'), dose('due', 'Morning pills')])).toMatchObject({
      tone: 'due',
      headline: 'Due now: Morning pills 8:00 AM',
    });
    expect(band([dose('given'), dose('later', 'Insulin', '20:00')])).toEqual({
      tone: 'done',
      headline: 'All done so far today',
      detail: 'Next: Insulin at 8:00 PM',
    });
    expect(band([dose('given')])).toMatchObject({ tone: 'done', headline: 'All done for today' });
  });

  it('FR-207 (IMP-004): empty, not-yet and skipped days are neutral, never green', () => {
    expect(band([])).toEqual({
      tone: 'neutral',
      headline: 'Nothing scheduled today',
      detail: null,
    });
    expect(band([dose('later', 'Insulin', '20:00')])).toEqual({
      tone: 'neutral',
      headline: 'Nothing due yet',
      detail: 'Next: Insulin at 8:00 PM',
    });
    expect(band([dose('given'), dose('skipped')])).toEqual({
      tone: 'neutral',
      headline: 'Done for today · 1 skipped',
      detail: null,
    });
    expect(band([dose('skipped'), dose('skipped')])).toMatchObject({
      tone: 'neutral',
      headline: 'Done for today · 2 skipped',
    });
    expect(band([dose('skipped'), dose('later', 'Insulin', '20:00')])).toEqual({
      tone: 'neutral',
      headline: 'Done so far · 1 skipped',
      detail: 'Next: Insulin at 8:00 PM',
    });
  });

  it('FR-207: many overdue are counted', () => {
    const b = band([dose('overdue', 'A'), dose('overdue', 'B'), dose('overdue', 'C')]);
    expect(b.headline).toBe('3 overdue: A 8:00 AM, B 8:00 AM and 1 more');
  });
});

describe('FR-218 early or late marks ask first', () => {
  const at = Date.parse('2026-12-06T15:00:00Z');
  const m = 60_000;
  it('FR-218: thresholds at 15 minutes early and 60 minutes late', async () => {
    const { markTiming, durationText } = await import('../../src/shared/today');
    expect(markTiming(at, at - 14 * m)).toBeNull();
    expect(markTiming(at, at - 15 * m)).toEqual({ kind: 'early', minutes: 15 });
    expect(markTiming(at, at + 59 * m)).toBeNull();
    expect(markTiming(at, at + 65 * m)).toEqual({ kind: 'late', minutes: 65 });
    expect(durationText(20)).toBe('20 minutes');
    expect(durationText(65)).toBe('1 hour 5 minutes');
    expect(durationText(120)).toBe('2 hours');
    expect(durationText(1)).toBe('1 minute');
  });
});
