import { describe, expect, it } from 'vitest';
import { doseLine, itemChoices } from '../../src/shared/history';
import { URINE_USUAL_MAX, urineUnusual } from '../../src/shared/measurements';
import { stopToday } from '../../src/shared/schedule';
import { niceTicks, rangeFloor } from '../../src/shared/trends';
import { formatHHMM } from '../../src/shared/tz';

// Asia/Karachi: UTC+5, no DST.
const at = (local: string) => Date.parse(`${local}+05:00`);

describe('002 FR-134 (IMP-074): the Stop warning never calls a marked dose "still to come"', () => {
  const d = (hhmm: string, status: string | null) => ({
    hhmm,
    at: new Date(at(`2026-12-09T${hhmm}`)).toISOString(),
    status,
  });
  it('the review case: 11:45 PM already given, Stop at 11:00 PM → nothing dropped, done', () => {
    const r = stopToday([d('23:45', 'given')], at('2026-12-09T23:00'));
    expect(r.dropped).toEqual([]);
    expect(r.kept).toEqual([{ hhmm: '23:45', status: 'given' }]);
    expect(r.open).toEqual([]);
    expect(r.done).toBe(true);
  });
  it('an unmarked dose still ahead is dropped and named', () => {
    const r = stopToday([d('08:00', 'given'), d('20:00', null)], at('2026-12-09T10:00'));
    expect(r.dropped).toEqual(['20:00']);
    expect(r.done).toBe(false);
  });
  it('a passed dose nobody marked stays open, so the day is not "done"', () => {
    const r = stopToday([d('08:00', null), d('20:00', 'skipped')], at('2026-12-09T10:00'));
    expect(r.dropped).toEqual([]);
    expect(r.open).toEqual(['08:00']);
    expect(r.kept).toEqual([{ hhmm: '20:00', status: 'skipped' }]);
    expect(r.done).toBe(false);
  });
  it('an item with no doses today is never "done"', () => {
    expect(stopToday([], at('2026-12-09T10:00')).done).toBe(false);
  });
  it('FR-139: after 11:30 PM was given and moved to 11:31 PM, nothing is called unmarked', () => {
    // Today has the one 11:30 PM dose (given); 11:31 PM is not a dose today.
    const r = stopToday([d('23:30', 'given')], at('2026-12-09T23:40'));
    expect(r.open).toEqual([]);
    expect(r.dropped).toEqual([]);
    expect(r.done).toBe(true);
  });
});

describe('004 FR-335 (IMP-079): a typed urine amount over 1,000 mL asks first', () => {
  it('asks above 1,000 mL only', () => {
    expect(URINE_USUAL_MAX).toBe(1000);
    expect(urineUnusual(1000)).toBe(false);
    expect(urineUnusual(1001)).toBe(true);
    expect(urineUnusual(1900)).toBe(true);
    expect(urineUnusual(null)).toBe(false);
  });
});

describe("008 FR-723 (IMP-087, IMP-116): dose counts start from the day's total", () => {
  const day = (total: number, given: number, skipped: number, notMarked: number) => ({
    total,
    given,
    skipped,
    notMarked,
  });
  it('the review case "0 of 1 given · 12 still open" now reads as what it is', () => {
    expect(doseLine(day(13, 0, 0, 1))).toBe('13 doses: 0 given, 12 to come');
  });
  it('a finished day has nothing "to come"', () => {
    expect(doseLine(day(13, 12, 1, 0))).toBe('13 doses: 12 given');
  });
});

describe('008 FR-731 (IMP-089): items with the same name are told apart', () => {
  const item = (id: string, name: string, times: string[], stopped = false) => ({
    id,
    versions: [
      { name, times, change: 'add' },
      ...(stopped ? [{ name, times: [], change: 'stop' }] : []),
    ],
  });
  it('adds times, and "(stopped)" for a stopped one; unique names unchanged', () => {
    const r = itemChoices(
      [
        item('a', 'Pills', ['08:00']),
        item('b', 'Pills', ['21:00'], true),
        item('c', 'Insulin', ['07:30']),
        item('d', 'pills', []),
      ],
      formatHHMM,
    );
    expect([...r].sort((x, y) => x.id.localeCompare(y.id))).toEqual([
      { id: 'a', name: 'Pills · 8:00 AM', stopped: false },
      { id: 'b', name: 'Pills · 9:00 PM (stopped)', stopped: true },
      { id: 'c', name: 'Insulin', stopped: false },
      { id: 'd', name: 'pills · anytime', stopped: false },
    ]);
  });
});

describe('009 FR-841 (IMP-083): the range axis does not drop to −500k', () => {
  it('the review data: −0.0001 next to 999,999.999 starts the axis at 0', () => {
    const min = -0.0001;
    const max = 999_999.999;
    const pad = Math.max((max - min) * 0.2, Math.abs(max) * 0.05, 0.5);
    const lo = rangeFloor(min, max, pad);
    expect(lo).toBe(0);
    expect(niceTicks(lo, max + pad, 4)[0]).toBe(0);
  });
  it('no value below 0 → never below 0', () => {
    expect(rangeFloor(5, 10, 100)).toBe(0);
    expect(rangeFloor(118, 122, 1)).toBe(117);
  });
  it('real negative values still get room below them', () => {
    expect(rangeFloor(-5, -5, 0.5)).toBeLessThan(-5);
    expect(rangeFloor(-20, 10, 6)).toBeLessThan(-20);
  });
});
