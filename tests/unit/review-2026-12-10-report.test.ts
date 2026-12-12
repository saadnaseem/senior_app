// Daily review 2026-12-10: the doctor report's zone and dates, same-name rows, and day addresses.
import { describe, expect, it } from 'vitest';
import {
  realCareDate,
  reportDate,
  sameNameNotes,
  zoneLabel,
  type ReportBody,
} from '../../src/shared/report';
import { addItemDates } from '../../src/worker/routes/report';

describe('CK-932 report zone and dates', () => {
  it('FR-932: the zone in words, the IANA id when there is no name', () => {
    const at = new Date('2026-12-09T20:00:00Z');
    expect(zoneLabel('America/Los_Angeles', at)).toBe('Pacific Time');
    expect(zoneLabel('America/New_York', at)).toBe('Eastern Time');
    expect(zoneLabel('Not/AZone', at)).toBe('Not/AZone');
  });
  it('FR-932: one date format, "Wed, Dec 9, 2026"', () => {
    expect(reportDate('2026-12-09')).toBe('Wed, Dec 9, 2026');
    expect(reportDate('2027-01-01')).toBe('Fri, Jan 1, 2027');
  });
});

describe('CK-934 same-name notes', () => {
  it('FR-934: a stopped and a current item with one name are told apart', () => {
    const notes = sameNameNotes([
      { itemId: 'a', name: 'ZZ Insulin', addedOn: '2026-12-01', stoppedOn: '2026-12-09' },
      { itemId: 'b', name: 'ZZ Insulin', addedOn: '2026-12-07', stoppedOn: null },
      { itemId: 'c', name: 'Pills', addedOn: '2026-12-01', stoppedOn: null },
    ]);
    expect(notes.get('a')).toBe('(stopped Dec 9)');
    expect(notes.get('b')).toBe('(added Dec 7)');
    expect(notes.has('c')).toBe(false);
  });
  it('FR-934: names match whatever the case; notes that still match are numbered', () => {
    const notes = sameNameNotes([
      { itemId: 'a', name: 'Pills', addedOn: '2026-12-07' },
      { itemId: 'b', name: 'pills ', addedOn: '2026-12-07' },
      { itemId: 'c', name: 'Pills', addedOn: '2026-12-08', stoppedOn: '2026-12-10' },
    ]);
    expect(notes.get('a')).toBe('(added Dec 7, #1)');
    expect(notes.get('b')).toBe('(added Dec 7, #2)');
    expect(notes.get('c')).toBe('(stopped Dec 10)');
  });
  it('FR-934: no dates still gives each row a number', () => {
    const notes = sameNameNotes([
      { itemId: 'a', name: 'Pills' },
      { itemId: 'b', name: 'Pills' },
    ]);
    expect([notes.get('a'), notes.get('b')]).toEqual(['(#1)', '(#2)']);
  });
});

describe('CK-732 day address', () => {
  it('FR-732: only real calendar dates open a day', () => {
    expect(realCareDate('2026-12-09')).toBe(true);
    expect(realCareDate('2028-02-29')).toBe(true);
    expect(realCareDate('2026-02-31')).toBe(false);
    expect(realCareDate('2026-02-29')).toBe(false);
    expect(realCareDate('2026-13-01')).toBe(false);
    expect(realCareDate('2026-00-10')).toBe(false);
    expect(realCareDate('2026-1-1')).toBe(false);
  });
});

describe('CK-934 item dates on the report', () => {
  const body = (names: string[]) =>
    ({
      items: names.map((name, n) => ({
        itemId: `i${n}`,
        name,
        kind: 'medicine',
        due: 1,
        given: 1,
        skipped: 0,
        notMarked: 0,
      })),
    }) as unknown as ReportBody;
  const fakeDb = (rows: { item_id: string; effective_from: string; change: string }[]) => {
    const asked: unknown[][] = [];
    const db = {
      prepare: () => ({
        bind: (...args: unknown[]) => {
          asked.push(args);
          return { all: async () => ({ results: rows }) };
        },
      }),
    } as unknown as D1Database;
    return { db, asked };
  };

  it('FR-934: no query when every name is different (NFR-901)', async () => {
    const { db, asked } = fakeDb([]);
    const b = body(['Pills', 'Insulin']);
    await addItemDates(db, b, 'America/Los_Angeles');
    expect(asked).toEqual([]);
    expect(b.items[0]!.addedOn).toBeUndefined();
  });

  it('FR-934: same names get their first care date and, when stopped last, the stop date', async () => {
    const { db, asked } = fakeDb([
      { item_id: 'i0', effective_from: '2026-12-01T16:00:00.000Z', change: 'add' },
      { item_id: 'i0', effective_from: '2026-12-10T05:00:00.000Z', change: 'stop' },
      { item_id: 'i1', effective_from: '2026-12-07T16:00:00.000Z', change: 'add' },
      { item_id: 'i1', effective_from: '2026-12-08T16:00:00.000Z', change: 'edit' },
    ]);
    const b = body(['ZZ Insulin', 'ZZ Insulin', 'Pills']);
    await addItemDates(db, b, 'America/Los_Angeles');
    expect(asked).toEqual([[JSON.stringify(['i0', 'i1'])]]);
    // 05:00 UTC on the 10th is still the 9th in Los Angeles.
    expect(b.items[0]).toMatchObject({ addedOn: '2026-12-01', stoppedOn: '2026-12-09' });
    expect(b.items[1]).toMatchObject({ addedOn: '2026-12-07', stoppedOn: null });
    expect(b.items[2]!.addedOn).toBeUndefined();
    const notes = sameNameNotes(b.items);
    expect([notes.get('i0'), notes.get('i1')]).toEqual(['(stopped Dec 9)', '(added Dec 7)']);
  });
});
