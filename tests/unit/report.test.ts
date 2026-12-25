import { describe, expect, it } from 'vitest';
import {
  dayCount,
  daysInRange,
  medicineList,
  percent,
  rangeProblem,
  shortenedRange,
  tickBoxes,
} from '../../src/shared/report';
import type { ItemKind, ItemVersion } from '../../src/shared/schedule';

describe('CK-101 report range', () => {
  const ok = (from: string, to: string) => rangeProblem(from, to, '2026-01-01', '2026-12-06');
  it('FR-901: any real range inside the chart, up to 366 days', () => {
    expect(ok('2026-11-07', '2026-12-06')).toBeNull();
    expect(ok('2026-12-06', '2026-12-06')).toBeNull();
    expect(ok('2026-01-01', '2026-12-06')).toBeNull();
  });
  it('FR-901: bad dates, reversed or too long ranges are invalid', () => {
    expect(ok('2026-02-30', '2026-03-01')).toBe('invalid_input');
    expect(ok('2026-12-06', '2026-12-01')).toBe('invalid_input');
    expect(rangeProblem('2025-01-01', '2026-01-02', '2024-01-01', '2026-12-06')).toBe(
      'invalid_input',
    );
    expect(ok('', '2026-12-06')).toBe('invalid_input');
  });
  it('FR-901: before the chart or after today is unknown', () => {
    expect(ok('2025-12-31', '2026-01-05')).toBe('day_unknown');
    expect(ok('2026-12-01', '2026-12-07')).toBe('day_unknown');
  });
  it('percent of given', () => {
    expect(percent(5, 7)).toBe(71);
    expect(percent(0, 0)).toBe(0);
  });
});

describe('IMP-003 report range length', () => {
  it('FR-902: counts both ends of the range', () => {
    expect(daysInRange('2026-12-07', '2026-12-07')).toBe(1);
    expect(daysInRange('2026-11-08', '2026-12-07')).toBe(30);
    expect(daysInRange('2027-02-27', '2027-03-01')).toBe(3);
    expect(dayCount(1)).toBe('1 day');
    expect(dayCount(30)).toBe('30 days');
  });
  it('FR-910: says when a range was cut at the chart start', () => {
    expect(shortenedRange('2026-11-08', '2026-12-07', '2026-12-07')).toEqual({
      start: '2026-12-07',
      days: 1,
      wanted: 30,
    });
    expect(shortenedRange('2026-11-08', '2026-12-07', '2026-11-01')).toBeNull();
    expect(shortenedRange('2026-12-07', '2026-12-07', '2026-12-07')).toBeNull();
  });
});

describe('CK-920 date errors name the field (IMP-020)', () => {
  it('FR-920: each problem is said under the date that has it', async () => {
    const { rangeFieldProblems } = await import('../../src/shared/report');
    const today = '2026-12-07';
    expect(rangeFieldProblems('2026-11-08', today, today)).toEqual({});
    expect(rangeFieldProblems('2026-11-08', '2026-12-08', today)).toEqual({
      to: "The To date can't be after today.",
    });
    expect(rangeFieldProblems('2026-12-05', '2026-12-01', today)).toEqual({
      from: 'Pick a From date on or before the To date.',
    });
    expect(rangeFieldProblems('2025-01-01', today, today)).toEqual({
      from: 'A report covers up to 366 days. Pick a later From date.',
    });
    expect(rangeFieldProblems('2026-02-30', '', today)).toEqual({
      from: 'Pick a real From date.',
      to: 'Pick a real To date.',
    });
    // Agrees with the server's check whenever it finds nothing.
    for (const [f, t] of [
      ['2026-11-08', today],
      ['2025-12-07', '2026-12-07'],
    ] as const) {
      expect(rangeFieldProblems(f, t, today)).toEqual({});
      expect(rangeProblem(f, t, '2025-01-01', today)).toBeNull();
    }
  });
});

describe('CK-938 medicine list (IMP-303)', () => {
  const T = Date.parse('2026-12-06T12:00:00Z');
  const v = (name: string, times: string[], more: object = {}) =>
    ({
      version: 1,
      name,
      doseText: null,
      usualBy: null,
      times,
      effectiveFrom: '2026-12-01T00:00:00.000Z',
      change: 'add' as const,
      ...more,
    }) as ItemVersion;
  const item = (id: string, kind: ItemKind, ...versions: ItemVersion[]) => ({ id, kind, versions });
  const prn = { gapHours: 4, maxPerDay: 3 };

  it('FR-938: the Schedule order, as-needed last, each with its last given time', () => {
    const list = medicineList(
      [
        item('p', 'medicine', v('Paracetamol', [], { asNeeded: prn, doseText: '500 mg' })),
        item('m', 'medicine', v('Metformin', ['20:00', '08:00'])),
        item('l', 'insulin', v('Lantus', ['21:00'], { doseText: '10 units' })),
        item('h', 'insulin', v('Humalog', ['08:00'])),
      ],
      new Map([['l', '2026-12-05T16:02:00.000Z']]),
      T,
    );
    expect(list.map((i) => i.name)).toEqual(['Humalog', 'Metformin', 'Lantus', 'Paracetamol']);
    expect(list[2]).toEqual({
      itemId: 'l',
      name: 'Lantus',
      kind: 'insulin',
      doseText: '10 units',
      times: ['21:00'],
      asNeeded: null,
      lastGivenAt: '2026-12-05T16:02:00.000Z',
    });
    expect(list[3]).toMatchObject({ asNeeded: prn, lastGivenAt: null });
  });

  it('FR-938: a box per time; per allowed dose for an as-needed medicine, 4 with no limit', () => {
    expect(tickBoxes({ times: ['08:00', '20:00'], asNeeded: null })).toBe(2);
    expect(tickBoxes({ times: [], asNeeded: prn })).toBe(3);
    expect(tickBoxes({ times: [], asNeeded: { gapHours: 4, maxPerDay: null } })).toBe(4);
  });

  it('FR-939: stopped items are absent, and BP checks and Other items; a waiting change is not on it', () => {
    const later = '2026-12-07T00:00:00.000Z';
    const list = medicineList(
      [
        item(
          's',
          'medicine',
          v('Stopped pill', ['08:00']),
          v('Stopped pill', ['08:00'], { version: 2, change: 'stop' }),
        ),
        item('b', 'bp', v('BP check', ['09:00'])),
        item('c', 'custom', v('Walk', ['10:00'])),
        item(
          'w',
          'medicine',
          v('Aspirin', ['08:00'], { doseText: '75 mg' }),
          v('Aspirin', ['09:00'], {
            version: 2,
            change: 'edit',
            doseText: '150 mg',
            effectiveFrom: later,
          }),
        ),
        item('n', 'medicine', v('Not yet', ['08:00'], { effectiveFrom: later })),
      ],
      new Map([['s', '2026-12-05T03:00:00.000Z']]),
      T,
    );
    expect(list.map((i) => [i.name, i.doseText, i.times])).toEqual([
      ['Aspirin', '75 mg', ['08:00']],
    ]);
  });
});
