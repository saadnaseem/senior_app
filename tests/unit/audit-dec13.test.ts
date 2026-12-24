// Audit of 2026-12-13 (IMP-179, IMP-180): small wrong outputs in the shared rules.
import { describe, expect, it } from 'vitest';
import { checkText } from '../../src/shared/asNeeded';
import { valueProblem } from '../../src/shared/measurements';
import { percent } from '../../src/shared/report';
import { summaryText } from '../../src/shared/summary';
import type { Dose } from '../../src/shared/today';
import { seriesStats } from '../../src/shared/trends';
import { lastActive } from '../../src/web/format';

const ZONE = 'Asia/Karachi';
const dose = (name: string, hhmm: string, at: string, record: Dose['record'] = null): Dose =>
  ({ itemId: name, kind: 'medicine', name, hhmm, at, state: 'due', record }) as Dose;

describe('006 FR-507 summary wording (IMP-179)', () => {
  it('FR-507: a dose that came due at the summary hour is "Due now", not "Not marked"', () => {
    const text = summaryText({
      recipientName: 'Dad',
      date: '2026-12-06',
      zone: ZONE,
      now: Date.parse('2026-12-06T16:00:05Z'), // 9:00:05 PM
      doses: [
        dose('Night insulin', '21:00', '2026-12-06T16:00:00.000Z'),
        dose('Old pill', '20:00', '2026-12-06T15:00:00.000Z'),
      ],
      bp: [],
      urine: [],
      urineTotalMl: 0,
      logs: [],
      appUrl: null,
    });
    expect(text.split('\n')).toEqual([
      'Dad · Sun 6 Dec · evening summary',
      'Doses: 0 of 1 given',
      'Not marked: Old pill 8:00 PM',
      'Due now: Night insulin 9:00 PM',
    ]);
  });
});

describe('numbers and words (IMP-180)', () => {
  it('010 FR-902: never 100% with a dose missed, nor 0% with one given', () => {
    expect(percent(199, 200)).toBe(99);
    expect(percent(1, 300)).toBe(1);
    expect(percent(200, 200)).toBe(100);
    expect(percent(0, 200)).toBe(0);
    expect(percent(1, 2)).toBe(50);
    expect(percent(0, 0)).toBe(0);
  });

  it('012 FR-1108: the average stays between lowest and highest', () => {
    const s = seriesStats({ points: [{ value: 1.125 }, { value: 1.125 }] } as never);
    expect(s.average).toBe(1.125);
    expect(s.low).toBe(1.125);
    expect(s.high).toBe(1.125);
  });

  it('013 FR-1305: a limit of one a day reads "once", not "1 times"', () => {
    const last = { by: 'Ayesha', takenAt: '2026-12-06T04:00:00.000Z' };
    const now = Date.parse('2026-12-06T10:00:00Z');
    expect(checkText({ kind: 'max', at: now, last, count: 1, max: 1 } as never, now, ZONE)).toBe(
      'Ayesha gave it at 9:00 AM. It has been given once today; the limit is 1 a day.',
    );
    expect(
      checkText({ kind: 'max', at: now, last, count: 2, max: 2 } as never, now, ZONE),
    ).toContain('given 2 times today');
  });

  it('004 FR-332: limits in a message use the app’s number format', () => {
    expect(valueProblem(5, 'mL', [1000, 5000])).toBe('Enter 1,000 to 5,000 mL.');
  });

  it('001 FR-013: "last active" in another year says the year', () => {
    const now = new Date('2026-12-13T12:00:00Z');
    expect(lastActive('2025-12-13T12:00:00Z', now)).toBe('Active Dec 13, 2025');
    expect(lastActive('2026-10-01T12:00:00Z', now)).toBe('Active Oct 1');
  });
});
