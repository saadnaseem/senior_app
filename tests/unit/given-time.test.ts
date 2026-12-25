// 003 FR-284, FR-285 (IMP-252, IMP-291): one rule for a picked given time.
import { describe, expect, it } from 'vitest';
import { givenAtProblem, givenInstant } from '../../src/shared/today';
import { doseInstant, localToUtc } from '../../src/shared/tz';

const ZONE = 'Asia/Karachi';
const NY = 'America/New_York';
const iso = (t: number) => new Date(t).toISOString();

/** The day and time picked, for a dose on `date` at `dose`, looked at at `now` (day, time). */
function pick(date: string, dose: string, hhmm: string, now: [string, string], zone = ZONE) {
  const at = iso(doseInstant(date, dose, zone));
  return givenInstant({ at }, date, hhmm, zone, localToUtc(now[0], now[1], zone));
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
      error:
        'That time has not happened yet today. On the day of the dose it is more than 12 hours too early.',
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
    givenAtProblem({ at: iso(dose) }, date, g, ZONE, now) === null;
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

describe('CK-284 a refusal says why, and a moved dose counts from its first time', () => {
  const at = (date: string, hhmm: string) => localToUtc(date, hhmm, ZONE);
  const D = '2026-12-06';

  it('FR-284: too early on the day of the dose is not "has not happened yet"', () => {
    expect(pick(D, '22:00', '09:00', [D, '22:30'])).toEqual({
      error: 'That is more than 12 hours before the dose.',
    });
  });

  it('FR-284: every clock time: what the sheet picks the server takes, what it refuses is refused', () => {
    const first = at(D, '08:00');
    const doses = [
      { at: iso(at(D, '21:00')) },
      { at: iso(at(D, '21:00')), movedFrom: { hhmm: '08:00', at: iso(first) } },
      { at: iso(at(D, '23:30')), movedFrom: { hhmm: '14:00', at: iso(at(D, '14:00')) } },
    ];
    for (const dose of doses)
      for (const now of [at(D, '10:00'), at(D, '21:30'), at('2026-12-07', '09:00')])
        for (let m = 0; m < 1440; m += 5) {
          const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
          const p = givenInstant(dose, D, hhmm, ZONE, now);
          const days = ['2026-12-05', D, '2026-12-07'].map((d) => at(d, hhmm));
          const taken = days.filter((t) => givenAtProblem(dose, D, t, ZONE, now) === null);
          if (p.at) expect(taken).toContain(Date.parse(p.at));
          else expect(taken).toEqual([]);
        }
  });

  it('FR-284: 8:05 AM for a dose moved from 8:00 AM to 9:00 PM is that morning', () => {
    const dose = { at: iso(at(D, '21:00')), movedFrom: { hhmm: '08:00', at: iso(at(D, '08:00')) } };
    for (const now of [at(D, '10:00'), at(D, '21:30'), at('2026-12-07', '09:00')])
      expect(givenInstant(dose, D, '08:05', ZONE, now)).toEqual(saved(D, '08:05'));
    // After midnight still means after midnight.
    expect(givenInstant(dose, D, '00:30', ZONE, at('2026-12-07', '09:00'))).toEqual(
      saved('2026-12-07', '00:30'),
    );
  });
});

describe('CK-284 the hour that happens twice', () => {
  const Z = (s: string) => Date.parse(s);
  it('FR-284: a time picked in the repeated hour is the latest one that has happened', async () => {
    const { localToUtcPast } = await import('../../src/shared/tz');
    // New York, 1 November 2026: 1:00 to 2:00 AM happens twice (05:00Z and 06:00Z).
    expect(iso(localToUtcPast('2026-11-01', '01:20', NY, Z('2026-11-01T06:40:00Z')))).toBe(
      '2026-11-01T06:20:00.000Z',
    );
    // In the first pass the second one has not happened yet.
    expect(iso(localToUtcPast('2026-11-01', '01:20', NY, Z('2026-11-01T05:50:00Z')))).toBe(
      '2026-11-01T05:20:00.000Z',
    );
    // 1:50 AM picked at the second 1:40 AM: only the first has happened.
    expect(iso(localToUtcPast('2026-11-01', '01:50', NY, Z('2026-11-01T06:40:00Z')))).toBe(
      '2026-11-01T05:50:00.000Z',
    );
    // Any other time, and any other day, is as before.
    for (const [d, t] of [
      ['2026-11-01', '00:59'],
      ['2026-11-01', '02:00'],
      ['2026-11-02', '01:20'],
      ['2026-03-08', '02:30'],
    ] as const)
      expect(localToUtcPast(d, t, NY, Z('2026-12-01T00:00:00Z')), `${d} ${t}`).toBe(
        localToUtc(d, t, NY),
      );
    // Lord Howe goes back by 30 minutes: 1:30 to 2:00 AM happens twice on 5 April 2026.
    const LH = 'Australia/Lord_Howe';
    const first = localToUtc('2026-04-05', '01:45', LH);
    expect(localToUtcPast('2026-04-05', '01:45', LH, first + 3_600_000)).toBe(first + 1_800_000);
  });

  it('FR-284: a dose given at the second 1:35 AM is saved then, not an hour early', () => {
    const dose = { at: '2026-11-01T05:30:00.000Z' };
    expect(givenInstant(dose, '2026-11-01', '01:35', NY, Z('2026-11-01T06:40:00Z'))).toEqual({
      at: '2026-11-01T06:35:00.000Z',
      date: '2026-11-01',
    });
    expect(givenInstant(dose, '2026-11-01', '01:35', NY, Z('2026-11-01T05:50:00Z'))).toEqual({
      at: '2026-11-01T05:35:00.000Z',
      date: '2026-11-01',
    });
  });
});
