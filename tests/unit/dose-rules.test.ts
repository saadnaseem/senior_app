// IMP-262: rules that lived untested inside Today's screen, now shared.
import { describe, expect, it } from 'vitest';
import {
  doseKey,
  doseRank,
  giveAllDoses,
  giveAllRows,
  givenAsks,
  isRinging,
  undoAsks,
  type Dose,
  type DoseRecord,
} from '../../src/shared/today';

const NOW = Date.parse('2026-12-23T15:00:00Z');
const at = (min: number) => new Date(NOW + min * 60_000).toISOString();
const record = (p: Partial<DoseRecord> = {}): DoseRecord => ({
  id: 'r',
  status: 'given',
  by: 'Omar',
  byId: 'omar',
  at: at(0),
  givenAt: at(0),
  reason: null,
  ...p,
});
const dose = (name: string, min: number, p: Partial<Dose> = {}): Dose => ({
  itemId: name,
  kind: 'medicine',
  name,
  doseText: null,
  usualBy: null,
  hhmm: '08:00',
  at: at(min),
  state: min > 0 ? 'later' : min > -30 ? 'due' : 'overdue',
  record: null,
  ...p,
});

describe('IMP-262 shared dose rules', () => {
  it('FR-264: overdue first, then due, then the rest; marked and missed doses are the rest', () => {
    expect(doseRank(dose('a', -40))).toBe(0);
    expect(doseRank(dose('a', -5))).toBe(1);
    expect(doseRank(dose('a', 60))).toBe(2);
    expect(doseRank(dose('a', -40, { missed: true }))).toBe(2);
    expect(doseRank(dose('a', -40, { record: record(), state: 'given' }))).toBe(2);
  });

  it('FR-276: Give all needs two doses at one time that can go together, and not well early', () => {
    const two = [dose('a', -5), dose('b', -5)];
    expect([...giveAllRows(two, NOW)]).toEqual([doseKey(two[0]!)]);
    expect(giveAllRows([dose('a', -5), dose('b', -6)], NOW).size).toBe(0);
    expect(giveAllRows([dose('a', -5), dose('i', -5, { kind: 'insulin' })], NOW).size).toBe(0);
    // 14 minutes early is near enough; 15 is not (FR-218).
    expect(giveAllRows([dose('a', 14), dose('b', 14)], NOW).size).toBe(1);
    expect(giveAllRows([dose('a', 15), dose('b', 15)], NOW).size).toBe(0);
  });

  it('FR-276: the button sits on the first row of its time that can be given with the others', () => {
    const list = [dose('i', -5, { kind: 'insulin' }), dose('a', -5), dose('b', -5)];
    expect([...giveAllRows(list, NOW)]).toEqual([doseKey(list[1]!)]);
    expect(giveAllDoses(list, list[0]!.at).map((d) => d.name)).toEqual(['a', 'b']);
  });

  it('FR-258: undoing asks for another person’s entry, or one older than 5 minutes', () => {
    expect(undoAsks(record(), 'omar', NOW)).toBe(false);
    expect(undoAsks(record(), 'saad', NOW)).toBe(true);
    expect(undoAsks(record({ at: at(-5) }), 'omar', NOW)).toBe(false);
    expect(undoAsks(record({ at: at(-6) }), 'omar', NOW)).toBe(true);
  });

  it('FR-218, FR-258, FR-260: Given asks when well early or late, undone, or given already', () => {
    const undone = { by: 'O', at: at(0), givenAt: null, undoneBy: 'O', undoneAt: at(0) };
    expect(givenAsks(dose('a', -5), NOW)).toBe(false);
    expect(givenAsks(dose('a', 15), NOW)).toBe(true);
    expect(givenAsks(dose('a', -60), NOW)).toBe(true);
    expect(givenAsks(dose('a', -5, { undone: { ...undone, status: 'given' } }), NOW)).toBe(true);
    expect(givenAsks(dose('a', -5, { undone: { ...undone, status: 'skipped' } }), NOW)).toBe(false);
    expect(
      givenAsks(dose('a', -5, { alsoGiven: { hhmm: '07:00', by: 'O', givenAt: null } }), NOW),
    ).toBe(true);
  });
});

describe('005 FR-408 (IMP-277) when Snooze and End are offered', () => {
  it('FR-408: from the dose’s time until its last alert, 2 hours after it', () => {
    expect(isRinging(dose('a', 1), NOW)).toBe(false);
    expect(isRinging(dose('a', 0), NOW)).toBe(true);
    expect(isRinging(dose('a', -119), NOW)).toBe(true); // +1 h 59
    expect(isRinging(dose('a', -121), NOW)).toBe(false); // +2 h 01
  });

  it('FR-408: a snooze that is still running keeps it ringing until it ends', () => {
    const snooze = (min: number) => ({ snooze: { by: 'Omar', until: at(min) } });
    expect(isRinging(dose('a', -125, snooze(3)), NOW)).toBe(true);
    expect(isRinging(dose('a', -130, snooze(-1)), NOW)).toBe(false);
  });

  it('FR-408: never once marked, or for one missed yesterday', () => {
    expect(isRinging(dose('a', -5, { record: record() }), NOW)).toBe(false);
    expect(isRinging(dose('a', -5, { missed: true }), NOW)).toBe(false);
  });
});
