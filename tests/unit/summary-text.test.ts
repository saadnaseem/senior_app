// 006 FR-507 (IMP-294): the evening summary's words after its own hour, and at Telegram's limit.
import { describe, expect, it } from 'vitest';
import type { LogItem } from '../../src/shared/measurements';
import { SUMMARY_MAX, summaryText, type SummaryInput } from '../../src/shared/summary';
import type { Dose } from '../../src/shared/today';
import { localToUtc } from '../../src/shared/tz';

const ZONE = 'Asia/Karachi';
const DATE = '2026-12-06';
const at = (hhmm: string) => new Date(localToUtc(DATE, hhmm, ZONE)).toISOString();
const dose = (name: string, hhmm: string, status?: 'given' | 'skipped', reason?: string): Dose =>
  ({
    itemId: name,
    kind: 'medicine',
    name,
    hhmm,
    at: at(hhmm),
    state: 'later',
    record: status ? { status, by: 'Omar', at: at('20:55'), givenAt: at('20:55'), reason } : null,
  }) as unknown as Dose;
const text = (over: Partial<SummaryInput>) =>
  summaryText({
    recipientName: 'Dad',
    date: DATE,
    zone: ZONE,
    now: Date.parse(at('21:00')),
    doses: [],
    bp: [],
    urine: [],
    urineTotalMl: 0,
    logs: [],
    appUrl: 'https://care.test',
    ...over,
  });

describe('FR-507 a dose after the summary hour', () => {
  it('FR-507: not marked yet: "still to come", never counted or called not marked', () => {
    const t = text({ doses: [dose('Pills', '20:00', 'given'), dose('Night insulin', '23:30')] });
    expect(t.split('\n')).toEqual([
      'Dad · Sun 6 Dec · evening summary',
      'Doses: 1 of 1 given',
      'Still to come: Night insulin 11:30 PM',
      'https://care.test/',
    ]);
  });

  it('FR-507: given or skipped ahead of time: counted, and no longer to come', () => {
    const t = text({
      doses: [
        dose('Night insulin', '23:30', 'given'),
        dose('Night pills', '22:00', 'skipped', 'Asleep'),
      ],
    });
    expect(t.split('\n').slice(1, -1)).toEqual([
      'Doses: 1 of 2 given · 1 skipped',
      'Skipped: Night pills 10:00 PM (Asleep)',
    ]);
  });

  it('FR-507: only later doses: no "0 of 0 given" line', () => {
    const t = text({ doses: [dose('Night insulin', '23:30')] });
    expect(t).not.toContain('Doses:');
    expect(t).not.toContain('Nothing was logged');
    expect(t).toContain('Still to come: Night insulin 11:30 PM');
  });
});

describe('FR-507 Telegram’s 4,096 characters', () => {
  /** One line per item, "{name}: done at 9:00 AM". */
  const log = (name: string): LogItem =>
    ({
      itemId: name,
      name,
      unit: null,
      entries: [{ value: null, unit: null, takenAt: at('09:00') }],
    }) as unknown as LogItem;
  /** A message exactly `size` characters long: 40 long lines and one that makes up the rest. */
  const sized = (size: number) => {
    const doses = [dose('Pills', '20:00')];
    const logs = Array.from({ length: 40 }, (_, i) => log(`Item ${i} ${'x'.repeat(60)}`));
    const base = text({ doses, logs: [...logs, log('Z')] }).length;
    return text({ doses, logs: [...logs, log('Z'.repeat(size - base + 1))] });
  };

  it('FR-507: a message of exactly 4,096 characters goes whole', () => {
    const t = sized(SUMMARY_MAX);
    expect(t).toHaveLength(4096);
    expect(t).not.toContain('more in the app');
    expect(t.split('\n').at(-2)).toMatch(/^Z+: done at 9:00 AM$/);
  });

  it('FR-507: one more and whole lines go from the end, with the doses and the link kept', () => {
    const t = sized(SUMMARY_MAX + 1);
    expect(t.length).toBeLessThanOrEqual(4096);
    const lines = t.split('\n');
    expect(lines.slice(0, 3)).toEqual([
      'Dad · Sun 6 Dec · evening summary',
      'Doses: 0 of 1 given',
      'Not marked: Pills 8:00 PM',
    ]);
    expect(lines.slice(-2)).toEqual(['… more in the app', 'https://care.test/']);
    expect(t).not.toContain('ZZ');
    // No line is cut in the middle.
    for (const l of lines.slice(3, -2)) expect(l).toMatch(/^Item \d+ x{60}: done at 9:00 AM$/);
    expect(lines.length).toBeGreaterThan(40);
  });
});
