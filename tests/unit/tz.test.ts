import { describe, expect, it } from 'vitest';
import {
  addDays,
  careDate,
  isValidHHMM,
  localToUtc,
  utcToLocal,
  viewerTime,
  zonesDiffer,
} from '../../src/shared/tz';

const iso = (ms: number) => new Date(ms).toISOString();

describe('CK-21 time-zone layer (NFR-102)', () => {
  const cases: [string, string, string, string][] = [
    // zone, local date, local time, expected UTC
    ['Asia/Karachi', '2026-12-06', '08:00', '2026-12-06T03:00:00.000Z'],
    ['Asia/Karachi', '2026-12-06', '00:00', '2026-12-05T19:00:00.000Z'],
    ['Asia/Karachi', '2026-12-06', '23:59', '2026-12-06T18:59:00.000Z'],
    ['America/New_York', '2026-12-06', '20:00', '2026-12-07T01:00:00.000Z'],
    ['America/New_York', '2026-07-01', '20:00', '2026-07-02T00:00:00.000Z'],
    ['Europe/London', '2026-12-06', '08:00', '2026-12-06T08:00:00.000Z'],
    ['Europe/London', '2026-07-01', '08:00', '2026-07-01T07:00:00.000Z'],
    // spring forward: New York 2026-03-08 02:00 → 03:00
    ['America/New_York', '2026-03-08', '01:59', '2026-03-08T06:59:00.000Z'],
    ['America/New_York', '2026-03-08', '03:00', '2026-03-08T07:00:00.000Z'],
    // London 2026-03-29 01:00 → 02:00
    ['Europe/London', '2026-03-29', '00:30', '2026-03-29T00:30:00.000Z'],
    ['Europe/London', '2026-03-29', '02:30', '2026-03-29T01:30:00.000Z'],
  ];
  it.each(cases)('NFR-102: %s %s %s → %s', (zone, date, hhmm, want) => {
    expect(iso(localToUtc(date, hhmm, zone))).toBe(want);
    expect(utcToLocal(want, zone)).toEqual({ date, hhmm });
  });

  it('FR-113: a time in the spring-forward gap moves to the first instant after it', () => {
    expect(iso(localToUtc('2026-03-08', '02:30', 'America/New_York'))).toBe(
      '2026-03-08T07:00:00.000Z',
    );
    expect(iso(localToUtc('2026-03-29', '01:15', 'Europe/London'))).toBe(
      '2026-03-29T01:00:00.000Z',
    );
  });

  it('FR-113: a time that happens twice on fall-back day is the first of the two', () => {
    // New York 2026-11-01 02:00 EDT → 01:00 EST
    expect(iso(localToUtc('2026-11-01', '01:30', 'America/New_York'))).toBe(
      '2026-11-01T05:30:00.000Z',
    );
    expect(iso(localToUtc('2026-10-25', '01:30', 'Europe/London'))).toBe(
      '2026-10-25T00:30:00.000Z',
    );
  });

  it('care date runs midnight to midnight in Dad’s zone', () => {
    expect(careDate('2026-12-05T18:59:00Z', 'Asia/Karachi')).toBe('2026-12-05');
    expect(careDate('2026-12-05T19:00:00Z', 'Asia/Karachi')).toBe('2026-12-06');
  });

  it('FR-112: Dad’s time on the viewer’s clock, with a day shift', () => {
    expect(viewerTime('2026-12-06', '08:00', 'Asia/Karachi', 'America/New_York')).toEqual({
      hhmm: '22:00',
      dayShift: -1,
    });
    expect(viewerTime('2026-12-06', '20:00', 'Asia/Karachi', 'Asia/Karachi')).toEqual({
      hhmm: '20:00',
      dayShift: 0,
    });
    expect(viewerTime('2026-12-06', '20:00', 'America/New_York', 'Asia/Karachi')).toEqual({
      hhmm: '06:00',
      dayShift: 1,
    });
  });

  it('helpers', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(isValidHHMM('08:00')).toBe(true);
    expect(isValidHHMM('8:00')).toBe(false);
    expect(isValidHHMM('24:00')).toBe(false);
    expect(zonesDiffer('Asia/Karachi', 'Asia/Karachi', Date.now())).toBe(false);
    expect(zonesDiffer('Asia/Karachi', 'America/New_York', Date.now())).toBe(true);
  });
});
