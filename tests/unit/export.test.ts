import { describe, expect, it } from 'vitest';
import {
  crc32,
  csv,
  exportFiles,
  exportYears,
  exportZip,
  zip,
  type ExportBody,
} from '../../src/shared/export';
import { parseCsv, unzip } from '../support/files';

// Dad in Karachi (UTC+5). Now is 7 Dec, 10:00 there.
const BODY: ExportBody = {
  format: 1,
  recipientName: 'Dad',
  timeZone: 'Asia/Karachi',
  startDate: '2026-12-06',
  generatedAt: '2026-12-07T05:00:00.000Z',
  generatedBy: 'Omar',
  items: [
    {
      id: 'i1',
      kind: 'insulin',
      versions: [
        {
          version: 1,
          change: 'add',
          name: 'Insulin',
          doseText: '10 units',
          usualBy: null,
          unit: null,
          times: ['08:00', '20:00'],
          effectiveFrom: '2026-12-06T02:00:00.000Z',
          savedAt: '2026-12-06T02:00:00.000Z',
          changedBy: 'Omar',
        },
        {
          version: 2,
          change: 'edit',
          name: 'Insulin (Lantus)',
          doseText: '10 units',
          usualBy: null,
          unit: null,
          times: ['08:00', '20:00'],
          effectiveFrom: '2026-12-06T16:00:00.000Z', // 21:00 on 6 Dec
          savedAt: '2026-12-06T16:00:00.000Z',
          changedBy: 'Ayesha',
        },
      ],
    },
    {
      id: 'c1',
      kind: 'custom',
      versions: [
        {
          version: 1,
          change: 'add',
          name: 'Blood sugar',
          doseText: null,
          usualBy: null,
          unit: 'mg/dL',
          times: [],
          effectiveFrom: '2026-12-06T02:30:00.000Z',
          savedAt: '2026-12-06T02:30:00.000Z',
          changedBy: 'Omar',
        },
      ],
    },
  ],
  doses: [
    {
      itemId: 'i1',
      scheduledAt: '2026-12-06T03:00:00.000Z',
      careDate: '2026-12-06',
      status: 'given',
      reason: null,
      givenAt: '2026-12-06T03:05:00.000Z',
      by: 'Omar',
      recordedAt: '2026-12-06T03:05:00.000Z',
      undoneAt: null,
      undoneBy: null,
    },
    {
      itemId: 'i1',
      scheduledAt: '2026-12-06T15:00:00.000Z',
      careDate: '2026-12-06',
      status: 'skipped',
      reason: '=HYPERLINK("x")',
      givenAt: null,
      by: 'Omar',
      recordedAt: '2026-12-06T15:40:00.000Z',
      undoneAt: '2026-12-06T15:45:00.000Z',
      undoneBy: 'Ayesha',
    },
    {
      itemId: 'i1',
      scheduledAt: '2026-12-06T15:00:00.000Z',
      careDate: '2026-12-06',
      status: 'given',
      reason: null,
      givenAt: '2026-12-06T15:10:00.000Z',
      by: 'Ayesha',
      recordedAt: '2026-12-07T04:00:00.000Z',
      undoneAt: null,
      undoneBy: null,
    },
  ],
  readings: [
    {
      kind: 'bp',
      systolic: 138,
      diastolic: 86,
      pulse: 72,
      volumeMl: null,
      note: 'after a walk',
      takenAt: '2026-12-06T05:00:00.000Z',
      careDate: '2026-12-06',
      by: 'Omar',
      recordedAt: '2026-12-06T05:00:00.000Z',
      removedAt: null,
      removedBy: null,
    },
    {
      kind: 'urine',
      systolic: null,
      diastolic: null,
      pulse: null,
      volumeMl: 300,
      takenAt: '2026-12-06T06:00:00.000Z',
      careDate: '2026-12-06',
      by: 'Ayesha, "Jr"',
      recordedAt: '2026-12-06T06:00:00.000Z',
      removedAt: null,
      removedBy: null,
    },
    {
      kind: 'urine',
      systolic: null,
      diastolic: null,
      pulse: null,
      volumeMl: 200,
      takenAt: '2026-12-06T07:00:00.000Z',
      careDate: '2026-12-06',
      by: 'Omar',
      recordedAt: '2026-12-06T07:00:00.000Z',
      removedAt: '2026-12-06T07:30:00.000Z',
      removedBy: 'Omar',
    },
  ],
  entries: [
    {
      itemId: 'c1',
      value: 132.5,
      unit: 'mg/dL',
      note: 'before lunch',
      takenAt: '2026-12-06T07:15:00.000Z',
      careDate: '2026-12-06',
      by: 'Omar',
      recordedAt: '2026-12-06T07:16:00.000Z',
      removedAt: null,
      removedBy: null,
    },
    {
      itemId: 'c1',
      value: 999,
      unit: 'mg/dL',
      note: null,
      takenAt: '2026-12-06T08:00:00.000Z',
      careDate: '2026-12-06',
      by: 'Omar',
      recordedAt: '2026-12-06T08:00:00.000Z',
      removedAt: '2026-12-06T08:05:00.000Z',
      removedBy: 'Omar',
    },
  ],
};

const table = (name: string, body = BODY) => {
  const f = exportFiles(body).find((x) => x.name === name)!;
  const [head, ...rows] = parseCsv(f.text);
  return rows.map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]])));
};

describe('CK-111 export files', () => {
  it('FR-1005/FR-1006: RFC 4180 quoting, BOM, CRLF and the formula guard', () => {
    const text = csv(
      ['a', 'b'],
      [
        ['x, "y"', 3],
        ['=1+1', null],
        ['-2', -2],
        ['line\nbreak', '@x'],
      ],
    );
    expect(text.startsWith('﻿a,b\r\n')).toBe(true);
    expect(parseCsv(text)).toEqual([
      ['a', 'b'],
      ['x, "y"', '3'],
      ["'=1+1", ''],
      ["'-2", '-2'],
      ['line\nbreak', "'@x"],
    ]);
  });

  it('FR-1002: every file is there', () => {
    expect(exportFiles(BODY).map((f) => f.name)).toEqual([
      'doses.csv',
      'blood_pressure.csv',
      'urine.csv',
      'other.csv',
      'as_needed.csv',
      'daily_summary.csv',
      'schedule.csv',
      'audit_log.csv',
      'data.json',
      'README.txt',
    ]);
  });

  it('FR-1003: doses that came due, live records only, name in force that day', () => {
    const d = table('doses.csv');
    expect(d.map((r) => [r.date, r.time, r.item, r.outcome, r.added_later])).toEqual([
      ['2026-12-06', '08:00', 'Insulin', 'given', 'no'],
      ['2026-12-06', '20:00', 'Insulin', 'given', 'yes'],
      ['2026-12-07', '08:00', 'Insulin (Lantus)', 'not marked', ''],
    ]);
    expect(d[1]).toMatchObject({
      given_at: '2026-12-06 20:10',
      marked_by: 'Ayesha',
      scheduled_at_utc: '2026-12-06T15:00:00.000Z',
      dose: '10 units',
    });
  });

  it('FR-320: BP and urine notes are in their tables and the audit log', () => {
    expect(table('blood_pressure.csv')[0]!.note).toBe('after a walk');
    expect(table('urine.csv')[0]!.note).toBe('');
    const audit = table('audit_log.csv').find((r) => r.value === '138/86, pulse 72');
    expect(audit?.reason).toBe('after a walk');
  });

  it('FR-1003: readings and the daily summary leave out removed entries', () => {
    expect(table('blood_pressure.csv')).toEqual([
      {
        date: '2026-12-06',
        time: '10:00',
        systolic: '138',
        diastolic: '86',
        pulse: '72',
        note: 'after a walk',
        recorded_by: 'Omar',
        taken_at_utc: '2026-12-06T05:00:00.000Z',
      },
    ]);
    expect(table('urine.csv').map((r) => [r.volume_ml, r.recorded_by])).toEqual([
      ['300', 'Ayesha, "Jr"'],
    ]);
    expect(table('daily_summary.csv')).toEqual([
      {
        date: '2026-12-06',
        doses_due: '2',
        doses_given: '2',
        doses_skipped: '0',
        doses_not_marked: '0',
        urine_total_ml: '300',
        urine_entries: '1',
        bp_readings: '1',
      },
      {
        date: '2026-12-07',
        doses_due: '1',
        doses_given: '0',
        doses_skipped: '0',
        doses_not_marked: '1',
        urine_total_ml: '0',
        urine_entries: '0',
        bp_readings: '0',
      },
    ]);
  });

  it('FR-1004: the audit log keeps undone and removed entries with who and when', () => {
    const a = table('audit_log.csv');
    expect(a).toHaveLength(8);
    expect(a.find((r) => r.status === 'undone')).toMatchObject({
      record: 'dose',
      item: 'Insulin',
      value: 'skipped',
      reason: `'=HYPERLINK("x")`,
      undone_or_removed_by: 'Ayesha',
    });
    expect(a.find((r) => r.status === 'removed')).toMatchObject({
      record: 'urine',
      value: '200 mL',
      undone_or_removed_by: 'Omar',
    });
  });

  it('FR-1002: schedule keeps every version', () => {
    expect(
      table('schedule.csv').map((r) => [r.version, r.change, r.name, r.times, r.changed_by]),
    ).toEqual([
      ['1', 'add', 'Insulin', '08:00 20:00', 'Omar'],
      ['2', 'edit', 'Insulin (Lantus)', '08:00 20:00', 'Ayesha'],
      ['1', 'add', 'Blood sugar', '', 'Omar'],
    ]);
    // 002 FR-147 (IMP-287).
    expect(table('schedule.csv').map((r) => r.high_alert)).toEqual(['yes', 'yes', 'no']);
    expect(table('schedule.csv').map((r) => [r.kind, r.unit])).toEqual([
      ['insulin', ''],
      ['insulin', ''],
      ['custom', 'mg/dL'],
    ]);
  });

  it("012 FR-1110: other.csv has live entries with value, unit, note and Dad's local time", () => {
    expect(table('other.csv')).toEqual([
      {
        date: '2026-12-06',
        time: '12:15',
        item: 'Blood sugar',
        value: '132.5',
        unit: 'mg/dL',
        note: 'before lunch',
        recorded_by: 'Omar',
        item_id: 'c1',
        taken_at_utc: '2026-12-06T07:15:00.000Z',
      },
    ]);
    expect(table('audit_log.csv').find((r) => r.value === '999 mg/dL')).toMatchObject({
      record: 'other',
      item: 'Blood sugar',
      status: 'removed',
    });
  });

  it('FR-1011: as-needed doses have their own file, and their limits are in the schedule', () => {
    const at = '2026-12-06T09:10:00.000Z';
    const version = {
      version: 1,
      change: 'add' as const,
      name: 'Paracetamol',
      doseText: '500 mg',
      usualBy: null,
      unit: null,
      times: [],
      effectiveFrom: '2026-12-06T02:00:00.000Z',
      savedAt: '2026-12-06T02:00:00.000Z',
      changedBy: 'Omar',
      asNeeded: { gapHours: 4, maxPerDay: null },
    };
    const entry = {
      itemId: 'p1',
      value: null,
      unit: null,
      note: 'headache',
      takenAt: at,
      careDate: '2026-12-06',
      by: 'Ayesha',
      recordedAt: at,
      removedAt: null,
      removedBy: null,
    };
    const body: ExportBody = {
      ...BODY,
      items: [...BODY.items, { id: 'p1', kind: 'medicine', versions: [version] }],
      entries: [
        ...BODY.entries,
        entry,
        { ...entry, note: 'twice by mistake', removedAt: at, removedBy: 'Omar' },
      ],
    };
    expect(table('as_needed.csv', body)).toEqual([
      {
        date: '2026-12-06',
        time: '14:10',
        item: 'Paracetamol',
        dose: '500 mg',
        note: 'headache',
        given_by: 'Ayesha',
        item_id: 'p1',
        given_at_utc: at,
      },
    ]);
    expect(table('other.csv', body).map((r) => r.item)).toEqual(['Blood sugar']);
    expect(
      table('audit_log.csv', body)
        .filter((r) => r.item_id === 'p1')
        .map((r) => [r.record, r.value, r.status]),
    ).toEqual([
      ['as-needed dose', 'given', 'live'],
      ['as-needed dose', 'given', 'removed'],
    ]);
    expect(
      table('schedule.csv', body).map((r) => [r.as_needed, r.min_hours_apart, r.max_per_day]),
    ).toEqual([
      ['no', '', ''],
      ['no', '', ''],
      ['no', '', ''],
      ['yes', '4', ''],
    ]);
  });

  it('FR-1002: an empty chart still has every file with its header row', () => {
    const empty: ExportBody = { ...BODY, items: [], doses: [], readings: [], entries: [] };
    const files = exportFiles(empty);
    expect(files).toHaveLength(10);
    expect(parseCsv(files[0]!.text)).toHaveLength(1);
  });
});

describe('CK-112 ZIP', () => {
  it('NFR-1002: CRC-32 is the standard one', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('NFR-1002: the archive reads back with matching CRCs and UTF-8 names', () => {
    const bytes = zip(
      [
        { name: 'a.txt', text: 'hi' },
        { name: 'ü/é.csv', text: 'x,y\r\n' },
      ],
      { date: '2026-12-07', hhmm: '10:00' },
    );
    expect([...unzip(bytes)]).toEqual([
      ['a.txt', 'hi'],
      ['ü/é.csv', 'x,y\r\n'],
    ]);
  });

  it('FR-1001: the download is one dated ZIP with the files in one folder', () => {
    const { fileName, bytes } = exportZip(BODY);
    expect(fileName).toBe('seniorApp-export-2026-12-07.zip');
    const files = unzip(bytes);
    expect([...files.keys()][0]).toBe('seniorApp-export-2026-12-07/doses.csv');
    expect(JSON.parse(files.get('seniorApp-export-2026-12-07/data.json')!)).toEqual(BODY);
  });
});

describe('CK-1010 the years to ask for (IMP-251)', () => {
  it('FR-1010: every year from the first day to today, by date', () => {
    expect(exportYears('2026-12-31', '2027-01-01')).toEqual([2026, 2027]);
    expect(exportYears('2026-12-06', '2029-03-01')).toEqual([2026, 2027, 2028, 2029]);
    expect(exportYears('2026-12-06', '2026-12-23')).toEqual([2026]);
  });
});
