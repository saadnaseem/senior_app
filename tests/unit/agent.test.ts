import { describe, expect, it } from 'vitest';
import { agentDay, agentDaySummary } from '../../src/shared/agent';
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

  it('FR-1430: one plain line names what is waiting and the urine total', () => {
    const day = agentDay({
      ...base,
      urineTotalMl: 200,
      doses: [dose({}), dose({ itemId: 'x', name: 'Aspirin', state: 'later', hhmm: '20:00' })],
    });
    expect(agentDaySummary(day)).toBe(
      'Dad, 2026-12-15, 9:42 AM his time (Asia/Karachi). 0 of 2 doses marked. Waiting: Metformin 8:00 AM. Urine today 200 ml.',
    );
  });
});
