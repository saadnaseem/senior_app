// 003 FR-284, FR-285 (IMP-252, IMP-291): one rule for a picked given time.
import { describe, expect, it } from 'vitest';
import { givenAtAllowed, givenInstant } from '../../src/shared/today';
import { doseInstant, localToUtc } from '../../src/shared/tz';

const ZONE = 'Asia/Karachi';
const NY = 'America/New_York';
const iso = (t: number) => new Date(t).toISOString();

/** The day and time picked, for a dose on `date` at `dose`, looked at at `now` (day, time). */
function pick(date: string, dose: string, hhmm: string, now: [string, string], zone = ZONE) {
  const at = iso(doseInstant(date, dose, zone));
  return givenInstant(at, date, hhmm, zone, localToUtc(now[0], now[1], zone));
}
const saved = (date: string, hhmm: string, zone = ZONE) => ({
  at: iso(localToUtc(date, hhmm, zone)),
  date,
});

describe('CK-284 which day a picked time is on', () => {
  it("FR-284: 12:30 AM picked for last night's 10:00 PM dose is the next day", () => {
    expect(pick('2026-12-06', '22:00', '00:30', ['2026-12-07', '00:31'])).toEqual(
      saved('2026-12-07', '00:30'),
    );
  });

  it('FR-284: a time that would be in the future is refused, not saved on the wrong day', () => {
    expect(pick('2026-12-06', '22:00', '00:50', ['2026-12-07', '00:31'])).toEqual({
      error: 'That time has not happened yet.',
    });
    expect(pick('2026-12-06', '08:00', '09:00', ['2026-12-06', '08:30'])).toEqual({
      error: 'That time has not happened yet.',
    });
  });

  it("FR-284: 9:50 PM for a 10:00 PM dose is the dose's own day, also marked days later", () => {
    for (const now of [
      ['2026-12-07', '00:31'],
      ['2026-12-20', '12:00'],
    ] as [string, string][])
      expect(pick('2026-12-06', '22:00', '21:50', now)).toEqual(saved('2026-12-06', '21:50'));
  });

  it('FR-284: 11:55 PM for a 12:10 AM dose is the evening before', () => {
    expect(pick('2026-12-06', '00:10', '23:55', ['2026-12-06', '00:20'])).toEqual(
      saved('2026-12-05', '23:55'),
    );
    // More than 2 hours before the dose is not the evening before.
    expect(pick('2026-12-06', '00:10', '21:00', ['2026-12-06', '00:20'])).toEqual({
      error: 'That time has not happened yet.',
    });
  });

  it('FR-284: a dose marked early this morning can still be corrected this morning', () => {
    expect(pick('2026-12-06', '23:00', '08:15', ['2026-12-06', '09:05'])).toEqual(
      saved('2026-12-06', '08:15'),
    );
  });

  it('FR-284: holds on the 25-hour and the 23-hour day', () => {
    // New York: clocks go back 2026-11-01 02:00, forward 2027-03-14 02:00.
    const late = (d: string, next: string, hhmm: string) =>
      expect(pick(d, '22:00', hhmm, [next, '05:00'], NY)).toEqual(saved(next, hhmm, NY));
    late('2026-10-31', '2026-11-01', '00:30');
    late('2026-10-31', '2026-11-01', '03:30');
    late('2026-11-01', '2026-11-02', '00:30');
    late('2027-03-13', '2027-03-14', '03:30');
    late('2027-03-14', '2027-03-15', '00:30');
    expect(pick('2026-11-01', '00:10', '23:55', ['2026-11-01', '00:20'], NY)).toEqual(
      saved('2026-10-31', '23:55', NY),
    );
    expect(pick('2027-03-14', '03:10', '01:55', ['2027-03-14', '03:20'], NY)).toEqual(
      saved('2027-03-14', '01:55', NY),
    );
  });
});

describe('CK-284 which instants are accepted', () => {
  const at = (date: string, hhmm: string) => localToUtc(date, hhmm, ZONE);
  const ok = (dose: number, date: string, g: number, now: number) =>
    givenAtAllowed(iso(dose), date, g, ZONE, now);
  const night = at('2026-12-06', '22:00');

  it('FR-284: once the dose is past, 12 hours before it is the limit', () => {
    const now = at('2026-12-07', '00:30');
    expect(ok(night, '2026-12-06', at('2026-12-06', '10:00'), now)).toBe(true);
    expect(ok(night, '2026-12-06', at('2026-12-06', '09:59'), now)).toBe(false);
    expect(ok(night, '2026-12-06', at('2026-12-06', '00:30'), now)).toBe(false);
  });

  it('FR-284: before the dose is due, the start of its care day is the limit', () => {
    const now = at('2026-12-06', '09:00');
    expect(ok(night, '2026-12-06', at('2026-12-06', '00:00'), now)).toBe(true);
    expect(ok(night, '2026-12-06', at('2026-12-05', '23:59'), now)).toBe(false);
  });

  it('FR-284: 2 hours before the dose is always allowed, across midnight, and no more', () => {
    const dose = at('2026-12-06', '00:10');
    const now = at('2026-12-06', '00:15');
    expect(ok(dose, '2026-12-06', at('2026-12-05', '22:10'), now)).toBe(true);
    expect(ok(dose, '2026-12-06', at('2026-12-05', '22:09'), now)).toBe(false);
  });

  it('FR-284: never the future, and never a time that is not one', () => {
    const now = at('2026-12-07', '00:30');
    expect(ok(night, '2026-12-06', now + 60_001, now)).toBe(false);
    expect(ok(night, '2026-12-06', NaN, now)).toBe(false);
  });
});
