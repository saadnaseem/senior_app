// Independent audit 2026-12-10: moved doses (002 FR-139), Given timing label (003 FR-218).
import { describe, expect, it } from 'vitest';
import { matchTimes, movesToday } from '../../src/shared/schedule';
import { timingText } from '../../src/shared/today';

const Z = 'Asia/Karachi'; // UTC+5, no DST
const at = (local: string) => Date.parse(`${local}+05:00`);
const iso = (local: string) => new Date(at(local)).toISOString();

describe('002 FR-139 (D-029): a moved marked time is one dose', () => {
  it('FR-139: pairs removed times with added ones, in the order of the day', () => {
    expect(matchTimes(['08:00'], ['09:00', '20:00'])).toEqual([{ from: '08:00', to: '09:00' }]);
    expect(matchTimes(['08:00', '20:00'], ['21:00'])).toEqual([{ from: '20:00', to: '21:00' }]);
    expect(matchTimes([], ['09:00'])).toEqual([]);
  });
  it('the question names the move and only real added doses', () => {
    const now = at('2026-12-09T01:10');
    // 01:00 given; moved to 03:30 and a new 05:00.
    expect(movesToday(['01:00'], ['03:30', '05:00'], ['01:00'], now, Z)).toEqual({
      moved: [{ from: '01:00', to: '03:30' }],
      late: [],
      added: ['05:00'],
    });
    // Nothing marked: nothing moves, both are new doses.
    expect(movesToday(['01:00'], ['03:30'], [], now, Z)).toEqual({
      moved: [],
      late: [],
      added: ['03:30'],
    });
    // A kept time is never a move.
    expect(movesToday(['01:00'], ['01:00', '03:30'], ['01:00'], now, Z)).toEqual({
      moved: [],
      late: [],
      added: ['03:30'],
    });
  });
});

describe('003 FR-218 (audit): a Given far from its time says so', () => {
  it('early, late and on time', () => {
    const dose = iso('2026-12-09T20:00');
    expect(timingText(dose, iso('2026-12-09T19:40'))).toBe(' · 20 minutes early');
    expect(timingText(dose, iso('2026-12-09T21:05'))).toBe(' · 1 hour 5 minutes late');
    expect(timingText(dose, iso('2026-12-09T20:30'))).toBe('');
    expect(timingText(dose, iso('2026-12-09T19:50'))).toBe('');
  });
});
