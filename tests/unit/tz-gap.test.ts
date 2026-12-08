import { describe, expect, it } from 'vitest';
import { dosesOn, type ItemVersion } from '../../src/shared/schedule';
import { addDays, careDate, doseInstant, localToUtc, utcToLocal } from '../../src/shared/tz';

const NY = 'America/New_York';
const iso = (ms: number) => new Date(ms).toISOString();

const version = (times: string[], effectiveFrom = '2027-01-01T00:00:00Z'): ItemVersion => ({
  version: 1,
  name: 'Pills',
  doseText: null,
  usualBy: null,
  times,
  unit: null,
  effectiveFrom,
  change: 'add',
});

/** The first date in a month whose `hhmm` falls in a spring-forward gap, if any. */
function gapDay(zone: string, month: string, hhmm: string): string | null {
  for (let d = `${month}-01`; d.startsWith(month); d = addDays(d, 1)) {
    if (utcToLocal(localToUtc(d, hhmm, zone), zone).hhmm !== hhmm) return d;
  }
  return null;
}

describe('FR-140 spring-forward gap: each time keeps its own instant', () => {
  it('FR-140: New York 2027-03-14: 02:15, 02:45 and 03:00 are distinct, in order, on the same day', () => {
    const at = (hhmm: string) => doseInstant('2027-03-14', hhmm, NY);
    expect(iso(at('01:59'))).toBe('2027-03-14T06:59:00.000Z');
    expect(iso(at('02:00'))).toBe('2027-03-14T06:59:30.000Z');
    expect(iso(at('02:15'))).toBe('2027-03-14T06:59:37.500Z');
    expect(iso(at('02:45'))).toBe('2027-03-14T06:59:52.500Z');
    expect(iso(at('02:59'))).toBe('2027-03-14T06:59:59.500Z');
    expect(iso(at('03:00'))).toBe('2027-03-14T07:00:00.000Z');
    expect(iso(at('03:15'))).toBe('2027-03-14T07:15:00.000Z'); // a real 03:15 is not met

    const times = [
      '01:59',
      ...Array.from({ length: 60 }, (_, m) => `02:${String(m).padStart(2, '0')}`),
      '03:00',
      '03:01',
    ];
    const instants = times.map(at);
    expect(new Set(instants).size).toBe(times.length);
    expect([...instants].sort((a, b) => a - b)).toEqual(instants);
    for (const t of instants) expect(careDate(t, NY)).toBe('2027-03-14');
  });

  it('FR-140: localToUtc keeps FR-113 (gap → first instant after it) for bounds and given-at', () => {
    expect(iso(localToUtc('2027-03-14', '02:15', NY))).toBe('2027-03-14T07:00:00.000Z');
    expect(iso(localToUtc('2027-03-14', '02:45', NY))).toBe('2027-03-14T07:00:00.000Z');
  });

  it('FR-140: on normal days and the fall-back day doseInstant is localToUtc', () => {
    for (const date of ['2027-03-13', '2027-03-15', '2027-06-01', '2027-11-07', '2027-12-31']) {
      for (const hhmm of ['00:00', '01:30', '02:15', '02:45', '03:00', '12:00', '23:59']) {
        expect(doseInstant(date, hhmm, NY)).toBe(localToUtc(date, hhmm, NY));
      }
    }
    for (const hhmm of ['02:15', '23:59'])
      expect(doseInstant('2027-03-14', hhmm, 'Asia/Karachi')).toBe(
        localToUtc('2027-03-14', hhmm, 'Asia/Karachi'),
      );
  });

  it('FR-140: a 30-minute gap (Lord Howe) keeps its times apart too', () => {
    const zone = 'Australia/Lord_Howe';
    const day = gapDay(zone, '2027-10', '02:10');
    expect(day).not.toBeNull();
    const ins = ['02:00', '02:10', '02:20', '02:29', '02:30'].map((h) =>
      doseInstant(day!, h, zone),
    );
    expect(new Set(ins).size).toBe(5);
    expect([...ins].sort((a, b) => a - b)).toEqual(ins);
  });

  it('FR-140: a gap at local midnight stays on its own care date and distinct', () => {
    // Chile, Lebanon and Cuba change at midnight; which of them still do depends on the tz data.
    const found = [
      ['America/Santiago', '2027-09'],
      ['Asia/Beirut', '2027-03'],
      ['America/Havana', '2027-03'],
    ]
      .map(([z, month]) => [z!, gapDay(z!, month!, '00:30')] as const)
      .find(([, d]) => d !== null);
    expect(found).toBeDefined();
    const [zone, day] = found!;
    const start = localToUtc(day!, '00:00', zone);
    const ins = ['00:00', '00:15', '00:30', '00:59'].map((h) => doseInstant(day!, h, zone));
    expect(new Set(ins).size).toBe(4);
    expect([...ins].sort((a, b) => a - b)).toEqual(ins);
    for (const t of ins) {
      expect(t).toBeGreaterThan(start);
      expect(careDate(t, zone)).toBe(day);
    }
  });

  it('FR-140: dosesOn gives three doses for 02:15, 02:45 and 03:00, and a record marks only one', () => {
    const v = version(['02:15', '02:45', '03:00']);
    const doses = dosesOn([v], '2027-03-14', NY);
    expect(doses.map((d) => d.hhmm)).toEqual(['02:15', '02:45', '03:00']);
    expect(new Set(doses.map((d) => d.at)).size).toBe(3);
    const marked = doses[0]!.at;
    // A record is keyed by its instant: only the 02:15 dose has it.
    expect(doses.filter((d) => d.at === marked)).toHaveLength(1);
    // Normal day: unchanged.
    expect(dosesOn([v], '2027-03-15', NY).map((d) => iso(d.at))).toEqual([
      '2027-03-15T06:15:00.000Z',
      '2027-03-15T06:45:00.000Z',
      '2027-03-15T07:00:00.000Z',
    ]);
  });
});
