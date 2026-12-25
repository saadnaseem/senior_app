import { describe, expect, it } from 'vitest';
import {
  agentDay,
  agentDaySummary,
  agentEntryLine,
  agentTime,
  matchItem,
  matchProblem,
  type AgentEntry,
} from '../../src/shared/agent';
import type { LogItem } from '../../src/shared/measurements';
import type { Dose } from '../../src/shared/today';

const NOW = Date.parse('2026-12-15T04:42:00Z'); // 9:42 AM in Karachi

function dose(over: Partial<Dose>): Dose {
  return {
    itemId: 'i',
    kind: 'medicine',
    name: 'Metformin',
    doseText: '500 mg',
    usualBy: null,
    hhmm: '08:00',
    at: '2026-12-15T03:00:00Z',
    state: 'overdue',
    record: null,
    ...over,
  };
}

const base = {
  recipient: 'Dad',
  zone: 'Asia/Karachi',
  date: '2026-12-15',
  now: NOW,
  bp: [],
  urine: [],
  urineTotalMl: 0,
  logs: [],
};

describe('CK-1411 get_day (014 spike)', () => {
  it("FR-1411: times are Dad's local time, and insulin is never marked in a group", () => {
    const day = agentDay({
      ...base,
      doses: [
        dose({}),
        dose({ itemId: 'l', kind: 'insulin', name: 'Lantus', doseText: '10 units' }),
        dose({
          itemId: 'v',
          name: 'Vitamin D',
          state: 'given',
          record: {
            id: 'r',
            status: 'given',
            by: 'Ayesha',
            byId: 'm',
            at: '2026-12-15T03:05:00Z',
            givenAt: '2026-12-15T03:05:00Z',
            reason: null,
          },
        }),
      ],
    });
    expect(day.localTimeNow).toBe('09:42');
    expect(day.doses.map((d) => [d.name, d.canMarkInGroup, d.highAlert])).toEqual([
      ['Metformin', true, false],
      ['Lantus', false, true],
      ['Vitamin D', false, false],
    ]);
    expect(day.doses[2]).toMatchObject({ by: 'Ayesha', givenAt: '08:05', status: 'given' });
  });

  const open = [dose({}), dose({ itemId: 'x', name: 'Aspirin', state: 'later', hhmm: '20:00' })];

  it('FR-1430: one plain line names what is waiting and the urine total', () => {
    const day = agentDay({ ...base, recipient: 'Mom', urineTotalMl: 200, doses: open });
    expect(day.isToday).toBe(true);
    expect(agentDaySummary(day)).toBe(
      'Mom, today 2026-12-15, 9:42 AM local time (Asia/Karachi). 0 of 2 doses marked. Waiting: Metformin 8:00 AM. Urine today 200 mL.',
    );
  });

  it('FR-1430: a past day does not say today, now or waiting', () => {
    const day = agentDay({ ...base, date: '2026-12-10', urineTotalMl: 900, doses: [dose({})] });
    expect(day.isToday).toBe(false);
    expect(agentDaySummary(day)).toBe(
      'Dad, 2026-12-10 (Asia/Karachi). 0 of 1 doses marked. Not marked: Metformin 8:00 AM. Urine that day 900 mL.',
    );
    const done = agentDay({ ...base, date: '2026-12-10', doses: [] });
    expect(agentDaySummary(done)).toBe(
      'Dad, 2026-12-10 (Asia/Karachi). 0 of 0 doses marked. Urine that day 0 mL.',
    );
  });

  it('FR-1411: readings are in mL', () => {
    const urine = {
      id: 'u',
      kind: 'urine' as const,
      systolic: null,
      diastolic: null,
      pulse: null,
      volumeMl: 200,
      takenAt: '2026-12-15T04:00:00Z',
      by: 'Ayesha',
    };
    expect(agentDay({ ...base, doses: [], urine: [urine] }).urine[0]!.value).toBe('200 mL');
  });
});

describe('CK-1411 as-needed medicines', () => {
  const entry = (takenAt: string) => ({
    id: takenAt,
    kind: 'custom' as const,
    systolic: null,
    diastolic: null,
    pulse: null,
    volumeMl: null,
    takenAt,
    by: 'Ayesha',
  });
  const panadol = (
    gapHours: number | null,
    maxPerDay: number | null,
    today: string[],
    recent: string[],
  ): LogItem => ({
    itemId: 'p',
    name: 'Panadol',
    unit: null,
    medicine: true,
    doseText: '500 mg',
    asNeeded: { gapHours, maxPerDay, recent: recent.map((takenAt) => ({ takenAt, by: 'Ayesha' })) },
    entries: today.map(entry),
  });
  const read = (item: LogItem, over: Partial<typeof base> = {}) =>
    agentDay({ ...base, ...over, doses: [], logs: [item] });
  const eight = '2026-12-15T03:00:00Z'; // 8:00 AM
  const lastNight = '2026-12-14T18:30:00Z'; // 11:30 PM the day before

  it('FR-1411: last dose, limits and the next allowed time', () => {
    const day = read(panadol(4, 3, [eight], [eight, lastNight]));
    expect(day.other[0]!.asNeeded).toEqual({
      doseText: '500 mg',
      minHoursApart: 4,
      maxPerDay: 3,
      lastGiven: { date: '2026-12-15', time: '08:00', by: 'Ayesha' },
      givenThatDay: 1,
      limitReached: false,
      nextAllowed: '2026-12-15 12:00',
    });
    expect(agentDaySummary(day)).toContain(
      'Panadol (as needed): last given 8:00 AM by Ayesha, next from 12:00 PM.',
    );
  });

  it('FR-1411: at the daily limit the next time is the next day, not the end of the gap', () => {
    const day = read(panadol(4, 1, [eight], [eight]));
    expect(day.other[0]!.asNeeded).toMatchObject({
      limitReached: true,
      nextAllowed: '2026-12-16 00:00',
    });
    expect(agentDaySummary(day)).toContain(
      'last given 8:00 AM by Ayesha, daily limit of 1 reached, next from 2026-12-16 12:00 AM.',
    );
  });

  it('FR-1411: a gap that runs past midnight outlasts the daily limit', () => {
    const late = '2026-12-15T17:00:00Z'; // 10:00 PM
    const day = read(panadol(6, 1, [late], [late]), { now: Date.parse('2026-12-15T17:30:00Z') });
    expect(day.other[0]!.asNeeded!.nextAllowed).toBe('2026-12-16 04:00');
  });

  it("FR-1411: last night's dose counts for the gap and not for today's limit", () => {
    const day = read(panadol(12, 1, [], [lastNight]));
    expect(day.other[0]!.asNeeded).toMatchObject({
      lastGiven: { date: '2026-12-14', time: '23:30' },
      givenThatDay: 0,
      limitReached: false,
      nextAllowed: '2026-12-15 11:30',
    });
  });

  it('FR-1411: no next time once the limits allow it, with no limits, or on a past day', () => {
    const next = (d: ReturnType<typeof read>) => d.other[0]!.asNeeded!.nextAllowed;
    expect(next(read(panadol(1, null, [eight], [eight])))).toBeUndefined();
    expect(next(read(panadol(null, null, [eight], [eight])))).toBeUndefined();
    expect(
      next(read(panadol(4, 1, [lastNight], [lastNight]), { date: '2026-12-14' })),
    ).toBeUndefined();
  });

  it('FR-1411: never given says nothing in the line; an Other item has no limits', () => {
    const day = read(panadol(4, 3, [], []));
    expect(day.other[0]!.asNeeded!.lastGiven).toBeNull();
    expect(agentDaySummary(day)).not.toContain('Panadol');
    const walk = read({ itemId: 'w', name: 'Walk', unit: 'min', entries: [] });
    expect(walk.other[0]!.asNeeded).toBeNull();
  });
});

describe('CK-1420 names (014)', () => {
  const items = [
    { name: 'Metformin', doseText: '500 mg' },
    { name: 'Vitamin D', doseText: '1 tablet' },
    { name: 'Vitamin B12', doseText: null },
    { name: 'Blood sugar' },
  ];
  const named = (said: string) => {
    const m = matchItem(said, items);
    return m.item ? m.item.name : matchProblem(said, m);
  };

  it('FR-1420: case, extra spaces and the dose text are ignored', () => {
    expect(named('metformin')).toBe('Metformin');
    expect(named('  METFORMIN  ')).toBe('Metformin');
    expect(named('Metformin 500 mg')).toBe('Metformin');
    expect(named('metformin  500   MG')).toBe('Metformin');
    expect(named('blood   sugar')).toBe('Blood sugar');
  });

  it('FR-1420: an exact name wins; otherwise the one item whose name has the words', () => {
    expect(named('vitamin d')).toBe('Vitamin D');
    expect(named('b12')).toBe('Vitamin B12');
    expect(named('sugar')).toBe('Blood sugar');
    expect(named('sugar blood')).toBe('Blood sugar');
    expect(matchItem('Vitamin', [{ name: 'Vitamin' }, { name: 'Vitamin D' }])).toEqual({
      item: { name: 'Vitamin' },
    });
  });

  it('FR-1420: several or none save nothing and list the names', () => {
    expect(named('vitamin')).toBe("'vitamin' could be Vitamin D, Vitamin B12. Name one.");
    expect(named('pills')).toBe(
      "No item is called 'pills'. The items are: Metformin, Vitamin D, Vitamin B12, Blood sugar.",
    );
    expect(named('   ')).toBe(
      'Name the item. The items are: Metformin, Vitamin D, Vitamin B12, Blood sugar.',
    );
    expect(matchProblem('walk', matchItem('walk', []) as never)).toBe(
      "No item is called 'walk'. There are no items to log yet; add one in the app.",
    );
    // Two items with one name: neither is picked.
    const twins = matchItem('weight', [{ name: 'Weight' }, { name: 'weight' }]);
    expect(twins.item).toBeUndefined();
    expect(matchProblem('weight', twins as never)).toBe(
      "'weight' could be Weight, weight. Name one.",
    );
  });
});

describe('CK-1421 times (014)', () => {
  const karachi = { zone: 'Asia/Karachi', now: NOW, recipient: 'Dad' }; // 9:42 AM, 2026-12-15
  const iso = (r: ReturnType<typeof agentTime>) =>
    'at' in r ? new Date(r.at).toISOString() : r.problem;

  it("FR-1421: nothing means now; HH:MM is read in Dad's zone", () => {
    expect(agentTime(undefined, karachi)).toEqual({ at: NOW });
    expect(agentTime('', karachi)).toEqual({ at: NOW });
    expect(agentTime('now', karachi)).toEqual({ at: NOW });
    expect(iso(agentTime('08:15', karachi))).toBe('2026-12-15T03:15:00.000Z');
    expect(iso(agentTime('8:15', karachi))).toBe('2026-12-15T03:15:00.000Z');
    expect(iso(agentTime('2026-12-14 23:00', karachi))).toBe('2026-12-14T18:00:00.000Z');
    expect(iso(agentTime('2026-12-14T23:00', karachi))).toBe('2026-12-14T18:00:00.000Z');
  });

  it('FR-1421: a full instant keeps its own zone', () => {
    expect(iso(agentTime('2026-12-14T19:15:00-08:00', karachi))).toBe('2026-12-15T03:15:00.000Z');
    expect(iso(agentTime('2026-12-15T03:15:00Z', karachi))).toBe('2026-12-15T03:15:00.000Z');
  });

  it("FR-1421: later than now is refused, in Dad's time; a minute ahead is the clock", () => {
    expect(iso(agentTime('20:30', karachi))).toBe(
      "8:30 PM is later than now in Dad's time (9:42 AM).",
    );
    expect(iso(agentTime('2026-12-16 08:00', karachi))).toBe(
      "2026-12-16 8:00 AM is later than now in Dad's time (9:42 AM).",
    );
    // 9:00 PM on the 14th in Los Angeles is 10:00 AM on the 15th in Karachi.
    expect(iso(agentTime('2026-12-14T21:00:00-08:00', karachi))).toBe(
      "10:00 AM is later than now in Dad's time (9:42 AM).",
    );
    expect(iso(agentTime('09:42', { ...karachi, now: NOW - 20_000 }))).toBe(
      new Date(NOW - 20_000).toISOString(),
    );
  });

  it('FR-1421: dates that do not exist and other forms are refused', () => {
    for (const bad of [
      '2026-02-30 09:00',
      '24:00',
      '09:60',
      '8am',
      'morning',
      '2026-12-14T23:00:00',
      '2026-02-30T09:00:00Z',
      '2026-12-14',
    ])
      expect(iso(agentTime(bad, karachi))).toMatch(/^Give the time as HH:MM on a 24-hour clock/);
  });

  it('FR-1421: on the night the clocks go back, a time said to be past is the later of the two', () => {
    // New York, 2026-11-01: 01:30 happens at 05:30Z and again at 06:30Z.
    const ny = { zone: 'America/New_York', recipient: 'Dad' };
    expect(iso(agentTime('01:30', { ...ny, now: Date.parse('2026-11-01T06:45:00Z') }))).toBe(
      '2026-11-01T06:30:00.000Z',
    );
    expect(iso(agentTime('01:30', { ...ny, now: Date.parse('2026-11-01T05:45:00Z') }))).toBe(
      '2026-11-01T05:30:00.000Z',
    );
  });
});

describe('CK-1430 the write answer (014)', () => {
  const entry: AgentEntry = {
    saved: true,
    removed: false,
    dryRun: false,
    entry: 'e1',
    kind: 'urine',
    name: 'Urine',
    value: '200 mL',
    date: '2026-12-15',
    time: '09:42',
    timeZone: 'Asia/Karachi',
    addedLater: false,
    by: 'Saad via Claude',
    urineTotalMl: 650,
  };

  it('FR-1430: one plain line for any person and any day', () => {
    expect(agentEntryLine(entry, 'log', 'Dad', '2026-12-15')).toBe(
      "Saved: urine 200 mL at 9:42 AM (Dad's time). Today's total 650 mL.",
    );
    expect(agentEntryLine({ ...entry, addedLater: true }, 'log', 'Ammi', '2026-12-16')).toBe(
      "Saved: urine 200 mL at 9:42 AM on 2026-12-15 (Ammi's time), added later. Total on 2026-12-15 650 mL.",
    );
    expect(
      agentEntryLine({ ...entry, saved: false, removed: true }, 'undo', 'Dad', '2026-12-15'),
    ).toBe("Removed: urine 200 mL at 9:42 AM (Dad's time). Today's total 650 mL.");
  });
});
