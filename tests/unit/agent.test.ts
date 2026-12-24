import { describe, expect, it } from 'vitest';
import { agentDay, agentDaySummary } from '../../src/shared/agent';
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
