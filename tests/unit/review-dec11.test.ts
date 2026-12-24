// Audit of 2026-12-10, first group built on 2026-12-11 (IMP-129, IMP-132, IMP-136, IMP-139, IMP-141).
import { describe, expect, it } from 'vitest';
import { cleanText, normaliseName } from '../../src/shared/names';
import { byDateTime } from '../../src/shared/report';
import { dosesOn, optionalText, type ItemVersion } from '../../src/shared/schedule';
import { isHighAlert, lastGivenOf, type Dose } from '../../src/shared/today';
import { median, seriesLine } from '../../src/shared/trends';
import { localToUtc } from '../../src/shared/tz';
import { CIRCLE_DAY_LIMIT, DAY_MS, countersFor } from '../../src/worker/lib/lockout';
import { lockedText } from '../../src/web/format';

describe('003 FR-273 high-alert items (IMP-136)', () => {
  it('FR-273: Insulin items and names that say insulin are high-alert; others are not', () => {
    expect(isHighAlert({ kind: 'insulin', name: 'Night shot' })).toBe(true);
    expect(isHighAlert({ kind: 'medicine', name: 'Lantus insulin' })).toBe(true);
    expect(isHighAlert({ kind: 'medicine', name: 'Vitamin D' })).toBe(false);
    // 002 FR-147 (IMP-287): brand names count, and the tick wins over kind and name.
    for (const name of ['Lantus', 'NovoRapid pen', 'humalog mix', 'TRESIBA'])
      expect(isHighAlert({ kind: 'medicine', name })).toBe(true);
    expect(isHighAlert({ kind: 'medicine', name: 'Lantus', highAlert: false })).toBe(false);
    expect(isHighAlert({ kind: 'insulin', name: 'Insulin', highAlert: null })).toBe(true);
    expect(isHighAlert({ kind: 'medicine', name: 'Warfarin', highAlert: true })).toBe(true);
  });

  it('FR-273: the last dose is the latest live Given of that item, by when it was given', () => {
    const dose = (itemId: string, record: Partial<NonNullable<Dose['record']>> | null): Dose =>
      ({
        itemId,
        record: record && {
          id: 'r',
          status: 'given',
          by: 'Omar',
          byId: 'm',
          at: '2026-12-06T03:00:00Z',
          givenAt: null,
          reason: null,
          ...record,
        },
      }) as Dose;
    const list = [
      dose('ins', { by: 'Sara', at: '2026-12-05T16:05:00Z' }),
      dose('ins', { by: 'Omar', at: '2026-12-06T03:10:00Z', givenAt: '2026-12-06T02:30:00Z' }),
      dose('ins', { status: 'skipped', at: '2026-12-06T04:00:00Z' }),
      dose('vit', { by: 'Ali', at: '2026-12-06T05:00:00Z' }),
      dose('ins', null),
    ];
    expect(lastGivenOf('ins', list)).toEqual({ by: 'Omar', at: '2026-12-06T02:30:00Z' });
    expect(lastGivenOf('none', list)).toBeNull();
  });
});

describe('010 FR-935 report order and range (IMP-129)', () => {
  it('FR-935: lists run by date, then clock time', () => {
    const rows = [
      { date: '2026-12-07', hhmm: '08:00' },
      { date: '2026-12-06', hhmm: '21:00' },
      { date: '2026-12-06', hhmm: '09:00' },
    ];
    expect(rows.sort(byDateTime).map((r) => `${r.date} ${r.hhmm}`)).toEqual([
      '2026-12-06 09:00',
      '2026-12-06 21:00',
      '2026-12-07 08:00',
    ]);
  });

  it('FR-935: an item counted from today adds no doses to the day before', () => {
    const zone = 'America/Los_Angeles';
    const v: ItemVersion = {
      version: 1,
      change: 'add',
      effectiveFrom: new Date(localToUtc('2026-12-07', '00:00', zone)).toISOString(),
      name: 'Midnight pill',
      doseText: null,
      usualBy: null,
      times: ['00:30', '21:00'],
      unit: null,
    };
    expect(dosesOn([v], '2026-12-06', zone)).toEqual([]);
    expect(dosesOn([v], '2026-12-07', zone).map((d) => d.hhmm)).toEqual(['00:30', '21:00']);
  });
});

describe('001 FR-067 hidden characters (IMP-139)', () => {
  it('FR-067: direction overrides are dropped and control characters become spaces', () => {
    expect(cleanText('Insulin‮gnp.exe')).toBe('Insulingnp.exe');
    expect(cleanText('a\u0000b\u0007c')).toBe('a b c');
    expect(cleanText('⁦Omar⁩')).toBe('Omar');
    expect(normaliseName('  Sara‭ ')).toBe('Sara');
    expect(optionalText('‮')).toBeNull();
  });

  it('FR-067: emoji joiners and ordinary scripts are kept', () => {
    const family = '👨‍👩‍👧';
    expect(cleanText(family)).toBe(family);
    expect(cleanText('عمر')).toBe('عمر');
  });
});

describe('009 FR-843 median (IMP-141)', () => {
  it('FR-843: middle value; the mean of the two middle ones for an even count', () => {
    expect(median([120, 300, 118])).toBe(120);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBe(0);
  });

  it('FR-843: Other items show the median from 3 numbers on', () => {
    const series = (values: number[]) => ({
      itemId: 'x',
      name: 'Sugar',
      unit: 'mg/dL',
      points: values.map((value, i) => ({ takenAt: `2026-12-0${i + 1}T08:00:00Z`, value })),
    });
    expect(seriesLine(series([100, 400, 110]) as never)).toContain('median 110 mg/dL');
    expect(seriesLine(series([100, 110]) as never)).not.toContain('median');
  });
});

describe('001 FR-065 daily PIN cap (IMP-132)', () => {
  it('FR-065: the circle has a 24-hour counter of 60 besides the 15-minute ones', () => {
    const day = countersFor('phone:x', '203.0.113.1', 'c1').find((c) => c.windowMs === DAY_MS);
    expect(day).toMatchObject({ key: 'circle-day:c1', limit: CIRCLE_DAY_LIMIT, circle: true });
    expect(CIRCLE_DAY_LIMIT).toBe(60);
  });

  it('FR-065: a short lock gives a time; the daily pause says tomorrow and who can help', () => {
    const now = Date.parse('2026-12-06T20:00:00Z');
    expect(lockedText(new Date(now + 15 * 60_000).toISOString(), now)).toMatch(
      /^Too many tries\. Try again at /,
    );
    const paused = lockedText(new Date(now + 24 * 3_600_000).toISOString(), now);
    expect(paused).toMatch(/joining is paused until .* tomorrow\. Ask an admin in the family/);
  });
});
