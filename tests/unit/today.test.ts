import { describe, expect, it } from 'vitest';
import { band, doseState, withDose, type Dose } from '../../src/shared/today';
import { latestOnly } from '../../src/web/live';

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
      headline: 'All given so far today',
      detail: 'Next: Insulin at 8:00 PM',
      shown: true,
    });
    expect(band([dose('given')])).toMatchObject({ tone: 'done', headline: 'All given today' });
  });

  it('FR-207 (IMP-004): empty, not-yet and skipped days are neutral, never green', () => {
    expect(band([])).toEqual({
      tone: 'neutral',
      headline: 'Nothing scheduled today',
      detail: null,
      shown: true,
    });
    expect(band([dose('later', 'Insulin', '20:00')])).toEqual({
      tone: 'neutral',
      headline: 'Nothing due yet',
      detail: 'Next: Insulin at 8:00 PM',
      shown: false,
    });
    expect(band([dose('given'), dose('skipped')])).toEqual({
      tone: 'neutral',
      headline: '1 of 2 given · 1 skipped',
      detail: null,
      shown: true,
    });
    expect(band([dose('skipped'), dose('skipped')])).toMatchObject({
      tone: 'neutral',
      headline: 'No doses given today · 2 skipped',
    });
    expect(band([dose('skipped'), dose('later', 'Insulin', '20:00')])).toEqual({
      tone: 'neutral',
      headline: 'No doses given yet · 1 skipped',
      detail: 'Next: Insulin at 8:00 PM',
      shown: true,
    });
  });

  it('FR-207: many overdue are counted', () => {
    const b = band([dose('overdue', 'A'), dose('overdue', 'B'), dose('overdue', 'C')]);
    expect(b.headline).toBe('3 doses overdue: A 8:00 AM, B 8:00 AM and 1 more');
  });
});

describe('CK-230 band against the dose list (IMP-052)', () => {
  const at = (iso: string, d: Dose): Dose => ({ ...d, at: iso });
  const bp = at('2026-12-06T16:40:00Z', dose('later', 'BP check', '21:40'));
  const insulin = at('2026-12-06T15:00:00Z', dose('later', 'Insulin', '20:00'));
  const pills = at('2026-12-06T03:00:00Z', dose('given', 'Morning pills', '08:00'));

  it('FR-230: "Next" is the earliest dose still to come, whatever the list order', () => {
    expect(band([bp, pills, insulin]).detail).toBe('Next: Insulin at 8:00 PM');
    expect(band([pills, insulin, bp]).detail).toBe('Next: Insulin at 8:00 PM');
  });

  it('FR-230: "All done so far" always names the dose still to come', () => {
    expect(band([pills, bp])).toEqual({
      tone: 'done',
      headline: 'All given so far today',
      detail: 'Next: BP check at 9:40 PM',
      shown: true,
    });
  });

  it("FR-230: yesterday's given or skipped doses do not colour today's band", () => {
    const lateGiven = at('2026-12-05T18:00:00Z', dose('given', 'Night insulin', '23:00'));
    const lateSkipped = at('2026-12-05T18:00:00Z', dose('skipped', 'Night pills', '23:00'));
    expect(band([insulin], [lateGiven])).toEqual({
      tone: 'neutral',
      headline: 'Nothing due yet',
      detail: 'Next: Insulin at 8:00 PM',
      shown: false,
    });
    expect(band([pills, insulin], [lateSkipped])).toMatchObject({
      tone: 'done',
      headline: 'All given so far today',
    });
    expect(band([], [lateGiven])).toMatchObject({ headline: 'Nothing scheduled today' });
  });

  it("FR-230: yesterday's open dose still makes the band overdue", () => {
    const lateOpen = at('2026-12-05T18:00:00Z', dose('overdue', 'Night insulin', '23:00'));
    expect(band([insulin], [lateOpen])).toMatchObject({
      tone: 'overdue',
      headline: 'Night insulin 11:00 PM last night is overdue',
    });
  });
});

describe('CK-231 recipient name (IMP-051)', () => {
  it('FR-231: quick reasons and the band label use the recipient name', async () => {
    const { quickReasons, bandLabel } = await import('../../src/shared/today');
    expect(quickReasons('Nani')).toEqual([
      'Nani refused',
      'Doctor said to hold it',
      'Not needed today',
    ]);
    expect(bandLabel('Nani')).toBe('How Nani is doing today');
    expect(quickReasons('Nani').join(' ')).not.toContain('Dad');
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
  it('FR-218: counted in whole clock minutes, so the note agrees with the two times shown', async () => {
    const { markTiming, timingText } = await import('../../src/shared/today');
    // 12:00 dose, given at 1:57:40: the row shows 1:57, so 1 hour 57 minutes.
    expect(markTiming(at, at + 117 * m + 40_000)).toEqual({ kind: 'late', minutes: 117 });
    expect(timingText('2026-12-06T15:00:00.000Z', '2026-12-06T16:57:40.000Z')).toBe(
      ' · 1 hour 57 minutes late',
    );
    // 59 minutes and 40 seconds late reads 59 minutes: still close enough to just mark.
    expect(markTiming(at, at + 59 * m + 40_000)).toBeNull();
    // 7:45:30 for an 8:00 dose reads 15 minutes early; 7:46:30 reads 14.
    expect(markTiming(at, at - 15 * m + 30_000)).toEqual({ kind: 'early', minutes: 15 });
    expect(markTiming(at, at - 14 * m + 30_000)).toBeNull();
  });
});

describe('CK-221 tap shows the saved dose at once (IMP-065)', () => {
  const at = '2026-12-06T03:00:00.000Z';
  const open = { ...dose('due'), at };
  const given: Dose = {
    ...open,
    state: 'given',
    record: {
      id: 'r1',
      status: 'given',
      at,
      by: 'Ayesha',
      byId: 'm1',
      givenAt: null,
      reason: null,
    },
  };

  it("FR-221: a returned dose replaces the same dose in today's list", () => {
    const body = { doses: [open, { ...dose('later', 'Pill', '20:00'), at: 'x' }], yesterday: null };
    const next = withDose(body, given)!;
    expect(next.doses[0]!.record).toEqual(given.record);
    expect(next.doses[1]).toBe(body.doses[1]);
    expect(body.doses[0]!.record).toBeNull(); // the old data is not changed in place
  });

  it("FR-221: it also finds yesterday's open dose; null when the dose is not on screen", () => {
    const body = { doses: [], yesterday: { date: '2026-12-05', doses: [open] } };
    expect(withDose(body, given)!.yesterday!.doses[0]!.record).toEqual(given.record);
    expect(withDose({ doses: [], yesterday: null }, given)).toBeNull();
  });

  it('FR-221: when refreshes overlap, an older reply that lands later is dropped', async () => {
    const shown: string[] = [];
    const resolvers: Array<(v: string) => void> = [];
    const load = latestOnly(
      () => new Promise<string>((resolve) => resolvers.push(resolve)),
      (v) => shown.push(v),
      () => shown.push('error'),
    );
    const first = load();
    const second = load();
    resolvers[1]!('new');
    await second;
    resolvers[0]!('old');
    await first;
    expect(shown).toEqual(['new']);
  });
});

describe('review 2026-12-09: the band', () => {
  it('FR-261: with something overdue, what is also due now is named', () => {
    expect(
      band([dose('overdue', 'Metformin', '01:00'), dose('due', 'Insulin', '02:40')]),
    ).toMatchObject({
      tone: 'overdue',
      headline: 'Metformin 1:00 AM is overdue',
      detail: 'Also due now: Insulin 2:40 AM',
    });
  });

  it("FR-259: yesterday's dose still inside its alert window is an alarm", () => {
    expect(band([dose('given')], [dose('overdue', 'Night insulin', '23:30')])).toMatchObject({
      tone: 'overdue',
      headline: 'Night insulin 11:30 PM last night is overdue',
    });
  });

  it('FR-207 (IMP-293): the band is shown once something is due, and not while a dose is overdue', () => {
    expect(band([dose('later')]).shown).toBe(false);
    expect(band([dose('overdue'), dose('due')]).shown).toBe(false);
    expect(band([dose('due')]).shown).toBe(true);
    expect(band([dose('given'), dose('later')]).shown).toBe(true);
    expect(band([]).shown).toBe(true);
  });
});
