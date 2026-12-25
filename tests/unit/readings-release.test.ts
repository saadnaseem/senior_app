// Readings release (2026-12-24): 004 FR-351 (Note), FR-352 (urine amounts), 010 FR-941 (BP by
// part of the day).
import { describe, expect, it } from 'vitest';
import {
  NOTE_ITEM_MAX,
  NOTE_MAX,
  QUICK_VOLUMES,
  isNoteItem,
  noteMaxFor,
  noteTooLong,
  urineAmountsOf,
  urineAmountsProblem,
  urineAmountsText,
  type LogItem,
} from '../../src/shared/measurements';
import { summaryText } from '../../src/shared/summary';
import { bpDayPart, bpDayParts, bpPartLine, bpStats, type BpPoint } from '../../src/shared/trends';
import { localToUtc } from '../../src/shared/tz';

const NY = 'America/New_York';
const iso = (date: string, hhmm: string, zone = NY) =>
  new Date(localToUtc(date, hhmm, zone)).toISOString();
const point = (date: string, hhmm: string, systolic: number, diastolic: number): BpPoint => ({
  takenAt: iso(date, hhmm),
  systolic,
  diastolic,
  pulse: null,
});

describe('010 FR-941 BP morning and evening', () => {
  it('FR-941: an 11:59 AM reading is morning', () => {
    expect(bpDayPart(iso('2026-12-09', '11:59'), NY)).toBe('morning');
    expect(bpDayPart(iso('2026-12-09', '00:00'), NY)).toBe('morning');
  });

  it('FR-941: 12:00 PM is in neither, and so is 4:59 PM', () => {
    expect(bpDayPart(iso('2026-12-09', '12:00'), NY)).toBeNull();
    expect(bpDayPart(iso('2026-12-09', '16:59'), NY)).toBeNull();
  });

  it('FR-941: 5:00 PM is evening, to the end of the day', () => {
    expect(bpDayPart(iso('2026-12-09', '17:00'), NY)).toBe('evening');
    expect(bpDayPart(iso('2026-12-09', '23:59'), NY)).toBe('evening');
  });

  it("FR-941: the part is by Dad's clock, not UTC or the viewer's", () => {
    // 01:30Z on 10 Dec is 8:30 PM on 9 Dec in New York and 6:30 AM in Karachi.
    expect(bpDayPart('2026-12-10T01:30:00Z', NY)).toBe('evening');
    expect(bpDayPart('2026-12-10T01:30:00Z', 'Asia/Karachi')).toBe('morning');
  });

  it('FR-941: a daylight-saving change day (clocks forward, 8 Mar 2026)', () => {
    // From 2 AM that day New York is UTC-4: noon is 16:00Z, the day before it was 17:00Z.
    expect(bpDayPart('2026-03-08T15:59:00Z', NY)).toBe('morning'); // 11:59 AM EDT
    expect(bpDayPart('2026-03-08T16:00:00Z', NY)).toBeNull(); // 12:00 PM EDT
    expect(bpDayPart('2026-03-08T20:59:00Z', NY)).toBeNull(); // 4:59 PM EDT
    expect(bpDayPart('2026-03-08T21:00:00Z', NY)).toBe('evening'); // 5:00 PM EDT
    expect(bpDayPart('2026-03-07T16:59:00Z', NY)).toBe('morning'); // 11:59 AM EST, the day before
    expect(bpDayPart('2026-03-07T21:59:00Z', NY)).toBeNull(); // 4:59 PM EST
    expect(bpDayPart('2026-03-08T06:30:00Z', NY)).toBe('morning'); // 1:30 AM, before the change
    expect(bpDayPart('2026-03-08T07:30:00Z', NY)).toBe('morning'); // 3:30 AM, after it
  });

  it('FR-941: a daylight-saving change day (clocks back, 1 Nov 2026)', () => {
    expect(bpDayPart('2026-11-01T16:59:00Z', NY)).toBe('morning'); // 11:59 AM EST
    expect(bpDayPart('2026-11-01T17:00:00Z', NY)).toBeNull(); // 12:00 PM EST
    expect(bpDayPart('2026-11-01T22:00:00Z', NY)).toBe('evening'); // 5:00 PM EST
    expect(bpDayPart('2026-11-01T05:30:00Z', NY)).toBe('morning'); // the first 1:30 AM
    expect(bpDayPart('2026-11-01T06:30:00Z', NY)).toBe('morning'); // the second 1:30 AM
    expect(bpDayPart('2026-10-31T20:59:00Z', NY)).toBeNull(); // 4:59 PM EDT, the day before
    expect(bpDayPart('2026-10-31T21:00:00Z', NY)).toBe('evening'); // 5:00 PM EDT
  });

  it('FR-941: count, average and median of each part; the overall average is unchanged', () => {
    const bp = [
      point('2026-12-08', '08:00', 120, 80),
      point('2026-12-08', '11:59', 130, 84),
      point('2026-12-09', '09:00', 170, 91),
      point('2026-12-09', '12:00', 200, 100), // neither
      point('2026-12-08', '17:00', 140, 90),
      point('2026-12-09', '21:30', 150, 70),
    ];
    const parts = bpDayParts(bp, NY);
    expect(parts.morning).toEqual({
      count: 3,
      systolic: 140,
      diastolic: 85,
      medianSystolic: 130,
      medianDiastolic: 84,
    });
    expect(parts.evening).toMatchObject({
      count: 2,
      systolic: 145,
      diastolic: 80,
      medianSystolic: 145,
      medianDiastolic: 80,
    });
    expect(bpStats(bp)).toMatchObject({ count: 6, systolic: 152, diastolic: 86 });
  });

  it('FR-941, FR-909: the line is numbers only, or "no readings"', () => {
    const parts = bpDayParts([point('2026-12-08', '08:00', 191, 112)], NY);
    expect(bpPartLine(parts.morning)).toBe('1 reading · average 191/112 · median 191/112 mmHg');
    expect(bpPartLine(parts.evening)).toBe('no readings');
    const three = bpDayParts(
      [120, 130, 170].map((s) => point('2026-12-08', '18:00', s, 80)),
      NY,
    );
    expect(bpPartLine(three.evening)).toBe('3 readings · average 140/80 · median 130/80 mmHg');
    expect(bpPartLine(three.evening)).not.toMatch(/high|low|normal|abnormal/i);
  });
});

describe('004 FR-352 urine quick amounts', () => {
  it('FR-352: four whole numbers, 1 to 2,000, rising', () => {
    expect(urineAmountsProblem([100, 200, 300, 400])).toBeNull();
    expect(urineAmountsProblem([1, 2, 1999, 2000])).toBeNull();
    for (const bad of [
      [0, 200, 300, 400],
      [100, 200, 300, 2001],
      [100, 150.5, 300, 400],
      [100, 200, 300],
      [100, 200, 300, 400, 500],
      [100, null, 300, 400],
      [100, Number.NaN, 300, 400],
    ])
      expect(urineAmountsProblem(bad)).toBe('Whole numbers, 1 to 2,000.');
    expect(urineAmountsProblem([100, 100, 300, 400])).toBe('Smallest first.');
    expect(urineAmountsProblem([400, 300, 200, 100])).toBe('Smallest first.');
  });

  it('FR-352: the defaults until one is set, and for a stored value that cannot be read', () => {
    expect(QUICK_VOLUMES).toEqual([100, 200, 300, 400]);
    expect(urineAmountsOf(null)).toEqual([100, 200, 300, 400]);
    expect(urineAmountsOf('[150,250,350,500]')).toEqual([150, 250, 350, 500]);
    expect(urineAmountsOf('not json')).toEqual([100, 200, 300, 400]);
    expect(urineAmountsOf('[1,2]')).toEqual([100, 200, 300, 400]);
    expect(urineAmountsOf('{"a":1}')).toEqual([100, 200, 300, 400]);
    expect(urineAmountsText([150, 250, 350, 1500])).toBe('150, 250, 350, 1,500 mL');
  });
});

describe('004 FR-351 the Note item', () => {
  it('FR-351: an Other item named Note with no unit takes 200 characters; others 80', () => {
    expect(isNoteItem({ name: 'Note', unit: null })).toBe(true);
    expect(isNoteItem({ name: ' note ', unit: '' })).toBe(true);
    expect(isNoteItem({ name: 'Note', unit: 'kg' })).toBe(false);
    expect(isNoteItem({ name: 'Notes for the nurse', unit: null })).toBe(false);
    expect(noteMaxFor({ name: 'Note', unit: null })).toBe(NOTE_ITEM_MAX);
    expect(NOTE_ITEM_MAX).toBe(200);
    expect(noteMaxFor({ name: 'Weight', unit: 'kg' })).toBe(NOTE_MAX);
    expect(noteMaxFor({ name: 'Walk', unit: null })).toBe(80);
    expect(noteTooLong('x'.repeat(200), 200)).toBe(false);
    expect(noteTooLong('x'.repeat(201), 200)).toBe(true);
    expect(noteTooLong(`  ${'x'.repeat(200)}  `, 200)).toBe(false);
    expect(noteTooLong(null, 80)).toBe(false);
  });

  it("FR-351: the evening summary prints the note's text, not only a time", () => {
    const ZONE = 'Asia/Karachi';
    const at = (hhmm: string) => iso('2026-12-06', hhmm, ZONE);
    const entry = (hhmm: string, note: string | null) => ({
      id: hhmm,
      kind: 'custom' as const,
      systolic: null,
      diastolic: null,
      pulse: null,
      volumeMl: null,
      takenAt: at(hhmm),
      by: 'Omar',
      value: null,
      unit: null,
      note,
    });
    const logs: LogItem[] = [
      {
        itemId: 'n',
        name: 'Note',
        unit: null,
        entries: [entry('14:10', 'Ate little at lunch'), entry('18:00', 'Slept after tea')],
      },
      { itemId: 'w', name: 'Walk', unit: null, entries: [entry('16:00', null)] },
    ];
    const text = summaryText({
      recipientName: 'Dad',
      date: '2026-12-06',
      zone: ZONE,
      now: Date.parse(at('21:00')),
      doses: [],
      bp: [],
      urine: [],
      urineTotalMl: 0,
      logs,
      appUrl: null,
    });
    expect(text.split('\n')).toEqual([
      'Dad · Sun 6 Dec · evening summary',
      'Note: Ate little at lunch at 2:10 PM; Slept after tea at 6:00 PM',
      'Walk: done at 4:00 PM',
    ]);
  });
});
