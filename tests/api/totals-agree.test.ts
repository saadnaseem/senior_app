// IMP-294: one made-up fortnight with everything that can go wrong in it. The doctor report, History,
// Trends and the export's daily_summary.csv must count it the same (010 FR-908, 011 FR-1003).
import { describe, expect, it } from 'vitest';
import { exportFiles, type ExportBody } from '../../src/shared/export';
import type { DaySummary } from '../../src/shared/history';
import { parseCsv } from '../support/files';
import { MIN, Phone, SETUP, freezeClock, joinAs } from './helpers';

const H = 60 * MIN;

/** Same numbers every run (mulberry32). */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type D = { itemId: string; at: string; kind: string; record: { id: string } | null };

/** 25 October to 7 November in New York, with the 25-hour day of 1 November in the middle. */
async function fortnight() {
  const random = seeded(294);
  const start = Date.parse('2026-10-25T11:00:00Z'); // 7 AM
  let t = start;
  const advance = freezeClock(start);
  const to = (next: number) => {
    advance(next - t);
    t = next;
  };
  const owner = new Phone();
  const made = await owner.req('POST', '/api/setup', { ...SETUP, timeZone: 'America/New_York' });
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, String(made.body.inviteUrl).split('/join/')[1]!, { newName: 'Ayesha' });
  const add = async (b: object) => (await owner.req('POST', '/api/schedule', b)).body;
  await add({ kind: 'insulin', name: 'Insulin', times: ['08:00', '20:00'] });
  const pills = await add({ kind: 'medicine', name: 'Pills', times: ['01:30', '09:00', '23:45'] });
  const vitamin = await add({ kind: 'medicine', name: 'Vitamin D', times: ['12:00'] });
  await add({ kind: 'custom', name: 'Walk', times: ['17:00'] });
  const did = { given: 0, skipped: 0, undone: 0, removed: 0 };

  for (let step = 1; step <= 56; step++) {
    to(start + step * 6 * H - 20 * MIN);
    const who = random() < 0.5 ? owner : ayesha;
    const body = (await who.req('GET', '/api/today')).body;
    for (const d of body.doses as D[]) {
      if (d.record || Date.parse(d.at) > t + H) continue;
      const r = random();
      if (r < 0.3) continue; // left open; may stay not marked
      const status = r < 0.8 ? 'given' : 'skipped';
      const saved = await who.req('POST', '/api/doses', { itemId: d.itemId, at: d.at, status });
      expect(saved.status).toBe(201);
      did[status]++;
      if (random() < 0.15) {
        await who.req('POST', `/api/doses/${saved.body.record.id}/undo`);
        did.undone++;
      }
    }
    const urine = await who.req('POST', '/api/measurements', {
      kind: 'urine',
      volumeMl: 50 + Math.floor(random() * 500),
    });
    if (random() < 0.2) {
      const { body: day } = await who.req('GET', '/api/today');
      expect(urine.status).toBe(201);
      await who.req('DELETE', `/api/measurements/${day.urine[0].id}`, {});
      did.removed++;
    }
    if (random() < 0.4)
      await who.req('POST', '/api/measurements', { kind: 'bp', systolic: 128, diastolic: 80 });
    if (step === 20)
      // New times and a new name from tomorrow.
      expect(
        (
          await owner.req('PUT', `/api/schedule/${pills.id}`, {
            version: 1,
            name: 'Pills (new)',
            times: ['10:00', '23:45'],
            startsTomorrow: true,
          })
        ).status,
      ).toBe(200);
    if (step === 30)
      expect(
        (await owner.req('DELETE', `/api/schedule/${vitamin.id}`, { version: 1 })).status,
      ).toBe(200);
  }
  return { owner, did };
}

type Sums = {
  due: number;
  given: number;
  skipped: number;
  notMarked: number;
  urineMl: number;
  bp: number;
};
const add = (rows: Sums[]) =>
  rows.reduce(
    (a, b) =>
      Object.fromEntries(
        Object.keys(a).map((k) => [k, a[k as keyof Sums] + b[k as keyof Sums]]),
      ) as Sums,
  );
const fromDay = (d: DaySummary): Sums => ({
  due: d.given + d.skipped + d.notMarked,
  given: d.given,
  skipped: d.skipped,
  notMarked: d.notMarked,
  urineMl: d.urineTotalMl,
  bp: d.bpCount,
});

describe('CK-295b the same range in every place', () => {
  it('FR-908, FR-1003, FR-723: report totals, History, Trends and daily_summary.csv are equal', async () => {
    const { owner, did } = await fortnight();
    // The seed really made each case.
    for (const n of Object.values(did)) expect(n).toBeGreaterThan(2);

    const get = async (path: string) => {
      const r = await owner.req('GET', path);
      expect(r.status).toBe(200);
      return r.body;
    };
    const history = (await get('/api/history')).days as DaySummary[];
    const trends = (await get('/api/trends?days=30')).days as DaySummary[];
    const csv = parseCsv(
      exportFiles((await get('/api/export')) as ExportBody).find(
        (f) => f.name === 'daily_summary.csv',
      )!.text,
    );
    const col = (row: string[], name: string) => Number(row[csv[0]!.indexOf(name)]);

    for (const [from, to] of [
      ['2026-10-25', '2026-11-08'], // everything, today included
      ['2026-10-28', '2026-11-04'], // across the change of clocks
      ['2026-11-01', '2026-11-01'], // the 25-hour day alone
    ] as const) {
      const within = (d: { date: string }) => d.date >= from && d.date <= to;
      const report = await get(`/api/report?from=${from}&to=${to}`);
      const fromReport: Sums = {
        ...report.totals,
        urineMl: report.urine.reduce((n: number, u: { totalMl: number }) => n + u.totalMl, 0),
        bp: report.bp.length,
      };
      const rows = csv.slice(1).filter((r) => r[0]! >= from && r[0]! <= to);
      expect(fromReport.notMarked).toBeGreaterThan(0);
      expect(fromReport.due).toBe(fromReport.given + fromReport.skipped + fromReport.notMarked);
      expect(add(history.filter(within).map(fromDay)), `History ${from}`).toEqual(fromReport);
      expect(add(trends.filter(within).map(fromDay)), `Trends ${from}`).toEqual(fromReport);
      expect(
        add(
          rows.map((r) => ({
            due: col(r, 'doses_due'),
            given: col(r, 'doses_given'),
            skipped: col(r, 'doses_skipped'),
            notMarked: col(r, 'doses_not_marked'),
            urineMl: col(r, 'urine_total_ml'),
            bp: col(r, 'bp_readings'),
          })),
        ),
        `CSV ${from}`,
      ).toEqual(fromReport);
      // The items and the lists under the totals add up to them too.
      const items = report.items as { due: number; given: number }[];
      expect(items.reduce((n, i) => n + i.due, 0)).toBe(fromReport.due);
      expect(items.reduce((n, i) => n + i.given, 0)).toBe(fromReport.given);
      expect(report.skips).toHaveLength(fromReport.skipped);
      expect(report.notMarked).toHaveLength(fromReport.notMarked);
    }
  });
});
