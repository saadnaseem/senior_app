// Review 2026-12-24 (IMP-347): edge cases the rules already get right, held by a test from now on.
import { describe, expect, it } from 'vitest';
import { bpProblems, urineProblem } from '../../src/shared/measurements';
import { isInstant, isTimeZone } from '../../src/shared/schemas';
import { careDate, dayClock, localToUtc, utcToLocal, viewerTime } from '../../src/shared/tz';

const iso = (ms: number) => new Date(ms).toISOString();
const HOUR = 3_600_000;

describe('FR-113 zones off the hour, and the ends of the year', () => {
  it('FR-113: a 45-minute offset (Kathmandu) keeps the day and its times', () => {
    const KTM = 'Asia/Kathmandu';
    expect(iso(localToUtc('2026-12-24', '08:00', KTM))).toBe('2026-12-24T02:15:00.000Z');
    expect(iso(dayClock('2026-12-24', KTM).start)).toBe('2026-12-23T18:15:00.000Z');
    expect(utcToLocal('2026-12-24T18:14:59Z', KTM)).toEqual({ date: '2026-12-24', hhmm: '23:59' });
    expect(utcToLocal('2026-12-24T18:15:00Z', KTM)).toEqual({ date: '2026-12-25', hhmm: '00:00' });
  });

  it('FR-203: a viewer 15 minutes behind Dad sees 12:10 AM as 11:55 PM the day before', () => {
    expect(viewerTime('2026-12-24', '00:10', 'Asia/Kathmandu', 'Asia/Kolkata')).toMatchObject({
      hhmm: '23:55',
      dayShift: -1,
    });
  });

  it('FR-113: the year turns at Dad’s midnight in a +13:45 zone (Chatham)', () => {
    const CH = 'Pacific/Chatham';
    expect(iso(localToUtc('2026-12-31', '23:59', CH))).toBe('2026-12-31T10:14:00.000Z');
    expect(careDate('2026-12-31T10:14:59Z', CH)).toBe('2026-12-31');
    expect(careDate('2026-12-31T10:15:00Z', CH)).toBe('2027-01-01');
  });

  it('FR-113: 29 February is a day like any other', () => {
    const c = dayClock('2028-02-29', 'UTC');
    expect(iso(c.start)).toBe('2028-02-29T00:00:00.000Z');
    expect((c.end - c.start) / HOUR).toBe(24);
    expect(iso(c.dose('23:59'))).toBe('2028-02-29T23:59:00.000Z');
    expect(careDate('2028-02-29T23:59:59Z', 'UTC')).toBe('2028-02-29');
    expect(careDate('2027-02-28T23:59:59Z', 'UTC')).toBe('2027-02-28');
  });

  it('FR-140: a gap at the end of the day (Nuuk, 11 PM to midnight) keeps its doses on that day, in order', () => {
    const NUUK = 'America/Godthab';
    const c = dayClock('2026-03-28', NUUK);
    expect((c.end - c.start) / HOUR).toBe(23);
    const times = ['22:59', '23:00', '23:30', '23:59'].map((t) => c.dose(t));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(new Set(times).size).toBe(4);
    expect(times.at(-1)!).toBeLessThan(c.end);
    for (const t of times) expect(careDate(t, NUUK)).toBe('2026-03-28');
  });

  it('FR-140: a two-hour gap (Troll) keeps every time distinct and in order', () => {
    const c = dayClock('2026-03-29', 'Antarctica/Troll');
    expect((c.end - c.start) / HOUR).toBe(22);
    const times = ['00:59', '01:00', '02:59', '03:00'].map((t) => c.dose(t));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(new Set(times).size).toBe(4);
  });
});

describe('FR-302 numbers that are not numbers', () => {
  it('FR-302: NaN, Infinity and negatives are refused for blood pressure', () => {
    expect(bpProblems(51, 50, null)).toEqual({});
    expect(bpProblems(NaN, 80, null)).toHaveProperty('systolic');
    expect(bpProblems(Infinity, 80, null)).toHaveProperty('systolic');
    expect(bpProblems(120, 80, NaN)).toHaveProperty('pulse');
    expect(Object.keys(bpProblems(-120, -80, -1)).sort()).toEqual([
      'diastolic',
      'pulse',
      'systolic',
    ]);
  });

  it('FR-302: urine takes whole millilitres from 1 to 2,000', () => {
    for (const bad of [0, 2001, 1.5, NaN, -5]) expect(urineProblem(bad), `${bad}`).not.toBeNull();
    for (const good of [1, 2000]) expect(urineProblem(good), `${good}`).toBeNull();
  });
});

describe('NFR-003 instants and time zones from outside', () => {
  it('NFR-003: only a whole, real instant is taken', () => {
    for (const ok of ['2026-12-06T10:00+14:00', '2028-02-29T23:59:59.999Z'])
      expect(isInstant(ok), ok).toBe(true);
    for (const bad of [
      '2026-12-06T10:00+99:00',
      '2026-12-06T10:60Z',
      '2026-12-06T10:00:00.1234Z',
      ' 2026-12-06T10:00Z',
      '2026-12-06t10:00z',
      '2027-02-29T10:00Z',
      'yesterday',
    ])
      expect(isInstant(bad), bad).toBe(false);
  });

  it('NFR-003: a time zone is one the phone knows', () => {
    for (const ok of ['Asia/Kathmandu', 'Etc/GMT+5', 'Asia/Karachi'])
      expect(isTimeZone(ok), ok).toBe(true);
    for (const bad of ['', 'GMT+5', 'local', 'Mars/Olympus'])
      expect(isTimeZone(bad), bad).toBe(false);
  });
});
