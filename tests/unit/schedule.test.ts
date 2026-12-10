import { describe, expect, it } from 'vitest';
import {
  compareRows,
  diffVersions,
  dosesOn,
  dropsToday,
  todayChange,
  versionAt,
  type ItemVersion,
} from '../../src/shared/schedule';

const Z = 'Asia/Karachi'; // UTC+5, no DST
const at = (local: string) => Date.parse(`${local}+05:00`);
const v = (
  version: number,
  effectiveFrom: string,
  times: string[],
  change: ItemVersion['change'] = 'edit',
): ItemVersion => ({
  version,
  effectiveFrom: new Date(at(effectiveFrom)).toISOString(),
  change,
  name: 'Insulin',
  doseText: null,
  usualBy: null,
  unit: null,
  times,
});
const hhmms = (versions: ItemVersion[], date: string) =>
  dosesOn(versions, date, Z).map((d) => d.hhmm);

describe('CK-22 schedule rules', () => {
  it('FR-109: version in force at an instant', () => {
    const vs = [v(1, '2026-12-01T09:00', ['08:00'], 'add'), v(2, '2026-12-06T10:00', ['09:00'])];
    expect(versionAt(vs, at('2026-12-01T08:59'))).toBeNull();
    expect(versionAt(vs, at('2026-12-06T09:59'))?.version).toBe(1);
    expect(versionAt(vs, at('2026-12-06T10:00'))?.version).toBe(2);
  });

  it('FR-109: 8:00 overdue, moved to 9:00 at 10:00 → today keeps 8:00, tomorrow 9:00', () => {
    const vs = [v(1, '2026-12-01T09:00', ['08:00'], 'add'), v(2, '2026-12-06T10:00', ['09:00'])];
    expect(hhmms(vs, '2026-12-06')).toEqual(['08:00']);
    expect(hhmms(vs, '2026-12-07')).toEqual(['09:00']);
  });

  it('FR-109: 20:00 moved to 21:00 at 10:00 → tonight at 21:00, no warning', () => {
    const vs = [
      v(1, '2026-12-01T09:00', ['08:00', '20:00'], 'add'),
      v(2, '2026-12-06T10:00', ['08:00', '21:00']),
    ];
    expect(hhmms(vs, '2026-12-06')).toEqual(['08:00', '21:00']);
    expect(dropsToday(['08:00', '20:00'], ['08:00', '21:00'], at('2026-12-06T10:00'), Z)).toEqual(
      [],
    );
  });

  it('FR-110: 20:00 moved to 09:00 at 10:00 → tonight’s 20:00 is dropped, with a warning', () => {
    const vs = [v(1, '2026-12-01T09:00', ['20:00'], 'add'), v(2, '2026-12-06T10:00', ['09:00'])];
    expect(hhmms(vs, '2026-12-06')).toEqual([]);
    expect(dropsToday(['20:00'], ['09:00'], at('2026-12-06T10:00'), Z)).toEqual(['20:00']);
  });

  it('FR-109: item added at 10:00 with 08:00 and 20:00 → only 20:00 today', () => {
    const vs = [v(1, '2026-12-06T10:00', ['08:00', '20:00'], 'add')];
    expect(hhmms(vs, '2026-12-06')).toEqual(['20:00']);
    expect(hhmms(vs, '2026-12-07')).toEqual(['08:00', '20:00']);
  });

  it('FR-106/FR-110: stopping at 10:00 with 20:00 ahead warns and ends the item', () => {
    const vs = [
      v(1, '2026-12-01T09:00', ['08:00', '20:00'], 'add'),
      v(2, '2026-12-06T10:00', [], 'stop'),
    ];
    expect(dropsToday(['08:00', '20:00'], [], at('2026-12-06T10:00'), Z)).toEqual(['20:00']);
    expect(hhmms(vs, '2026-12-06')).toEqual(['08:00']);
    expect(hhmms(vs, '2026-12-07')).toEqual([]);
  });

  it('FR-110: removing a time already past today gives no warning', () => {
    expect(dropsToday(['08:00', '20:00'], ['20:00'], at('2026-12-06T10:00'), Z)).toEqual([]);
  });

  it('FR-101: rows by time, then insulin / medicine / BP, then name', () => {
    const rows = [
      { hhmm: '08:00', kind: 'bp' as const, name: 'BP check' },
      { hhmm: '08:00', kind: 'medicine' as const, name: 'Morning pills' },
      { hhmm: '07:30', kind: 'medicine' as const, name: 'B' },
      { hhmm: '08:00', kind: 'insulin' as const, name: 'Insulin' },
      { hhmm: '08:00', kind: 'medicine' as const, name: 'Aspirin' },
    ];
    expect(rows.sort(compareRows).map((r) => r.name)).toEqual([
      'B',
      'Insulin',
      'Aspirin',
      'Morning pills',
      'BP check',
    ]);
  });

  it('FR-107: diff lists only changed fields', () => {
    const a = {
      name: 'Insulin',
      doseText: '10 units',
      usualBy: null,
      unit: null,
      times: ['08:00', '20:00'],
    };
    expect(diffVersions(a, { ...a, times: ['08:00', '21:00'] })).toEqual([
      { field: 'times', before: ['08:00', '20:00'], after: ['08:00', '21:00'] },
    ]);
    expect(diffVersions(null, a).map((c) => c.field)).toEqual(['name', 'doseText', 'times']);
  });

  it('FR-110: any change to what is left today is reported, before and after', () => {
    const now = at('2026-12-06T08:05');
    expect(todayChange(['08:00', '20:00'], ['09:00', '20:00'], now, Z)).toEqual({
      before: ['20:00'],
      after: ['09:00', '20:00'],
    });
    expect(todayChange(['20:00'], ['21:00'], now, Z)).toEqual({
      before: ['20:00'],
      after: ['21:00'],
    });
    expect(todayChange(['08:00', '20:00'], ['07:00', '20:00'], now, Z)).toBeNull();
  });

  it('FR-117: a recorded dose stays under the version that scheduled it after an edit or stop', () => {
    const add = v(1, '2026-12-06T07:00', ['20:00'], 'add');
    const moved = [add, v(2, '2026-12-06T19:45', ['21:00'])];
    const stopped = [add, v(2, '2026-12-06T19:45', [], 'stop')];
    const recorded = (t: number) => t === at('2026-12-06T20:00');
    const keep = (vs: ItemVersion[]) =>
      dosesOn(vs, '2026-12-06', Z, recorded).map((d) => `${d.hhmm} v${d.version.version}`);
    expect(hhmms(moved, '2026-12-06')).toEqual(['21:00']); // without the record: orphaned
    // 002 FR-139 (D-029): the marked 20:00 dose takes the move; 21:00 is not a second dose.
    expect(keep(moved)).toEqual(['20:00 v1']);
    expect(dosesOn(moved, '2026-12-06', Z, recorded)[0]!.movedTo?.hhmm).toBe('21:00');
    expect(keep(stopped)).toEqual(['20:00 v1']);
    // A record never resurrects a time before the item existed.
    expect(dosesOn([add], '2026-12-05', Z, () => true)).toEqual([]);
  });
});

describe('CK-130 new item with a time already past (IMP-015)', () => {
  it('FR-130: times already past today start tomorrow; later ones count today', async () => {
    const { passedToday } = await import('../../src/shared/schedule');
    const now = at('2026-12-06T10:00');
    expect(passedToday(['20:00', '08:00', ''], now, Z)).toEqual({
      passed: ['08:00'],
      ahead: ['20:00'],
    });
    expect(passedToday(['07:00', '09:59'], now, Z)).toEqual({
      passed: ['07:00', '09:59'],
      ahead: [],
    });
    expect(passedToday(['10:01'], now, Z)).toEqual({ passed: [], ahead: ['10:01'] });
    // Matches FR-109: the item added at 10:00 has its 08:00 dose from tomorrow only.
    const added = [v(1, '2026-12-06T10:00', ['08:00', '20:00'], 'add')];
    expect(hhmms(added, '2026-12-06')).toEqual(['20:00']);
    expect(hhmms(added, '2026-12-07')).toEqual(['08:00', '20:00']);
  });
});
