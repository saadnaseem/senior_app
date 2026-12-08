// IMP-026: CPU for History (summaries), Trends (summaries over the range) and the Report with
// 10 items x 5 versions x 3 times, at 90 and 366 days, America/New_York (DST days included).
// The D1 database is a stand-in that answers the three or four queries from memory, so only the
// Worker-side computing is timed.
import { describe, it } from 'vitest';
import { dosesOn, type ItemVersion } from '../../src/shared/schedule';
import { addDays, localToUtc } from '../../src/shared/tz';
import { summaries } from '../../src/worker/lib/history';
import { buildReport } from '../../src/worker/lib/report';

const ZONE = 'America/New_York';
const TO = '2027-11-30';
const DAYS = 366;
const FROM = addDays(TO, -(DAYS - 1));

interface Item {
  id: string;
  versions: ItemVersion[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const items: Item[] = Array.from({ length: 10 }, (_, i) => ({
  id: `item-${i}`,
  versions: Array.from({ length: 5 }, (_, k) => {
    const day = addDays(FROM, Math.floor((k * DAYS) / 5));
    return {
      version: k + 1,
      name: `Item ${i} v${k + 1}`,
      doseText: null,
      usualBy: null,
      times: [`${pad(7 + (i % 3))}:${pad(k * 5)}`, `${pad(13 + (i % 2))}:00`, `21:${pad(i * 3)}`],
      unit: null,
      effectiveFrom: new Date(localToUtc(day, '06:00', ZONE)).toISOString(),
      change: k === 0 ? 'add' : 'edit',
    } satisfies ItemVersion;
  }),
}));

// About two in three doses recorded, given or skipped.
const records: { item_id: string; scheduled_at: string; care_date: string; status: string }[] = [];
for (let date = FROM; date <= TO; date = addDays(date, 1)) {
  for (const item of items) {
    for (const d of dosesOn(item.versions, date, ZONE)) {
      if ((d.at / 60_000) % 3 === 0) continue;
      records.push({
        item_id: item.id,
        scheduled_at: new Date(d.at).toISOString(),
        care_date: date,
        status: (d.at / 60_000) % 7 === 0 ? 'skipped' : 'given',
      });
    }
  }
}
const itemRows = items.flatMap((item) =>
  item.versions.map((v) => ({
    id: item.id,
    kind: 'medicine',
    version: v.version,
    name: v.name,
    dose_text: v.doseText,
    usual_by: v.usualBy,
    times: JSON.stringify(v.times),
    effective_from: v.effectiveFrom,
    change: v.change,
    unit: v.unit,
    value_range: null,
  })),
);

/** Just enough of D1 for loadItems, the dose records, measurements and custom series. */
const db = {
  prepare(sql: string) {
    let args: unknown[] = [];
    const stmt = {
      bind: (...a: unknown[]) => {
        args = a;
        return stmt;
      },
      // Dose records are asked for by care_date BETWEEN ? AND ? (the 2nd and 3rd values).
      all: async () => ({
        results: sql.includes('FROM care_item i')
          ? itemRows
          : sql.includes('FROM dose_record')
            ? records
                .filter((r) => r.care_date >= String(args[1]) && r.care_date <= String(args[2]))
                .map((r) => ({ ...r, reason: null, by_name: 'Omar' }))
            : [],
      }),
      first: async () => null,
    };
    return stmt;
  },
} as unknown as D1Database;

const circle = {
  id: 'c1',
  time_zone: ZONE,
  created_at: new Date(localToUtc(FROM, '00:00', ZONE)).toISOString(),
  recipient_name: 'Dad',
};
const t = localToUtc(TO, '23:00', ZONE);

/** Median wall time of `runs` calls, after two warm-up calls. */
async function time(label: string, fn: () => Promise<unknown>, runs = 15) {
  await fn();
  await fn();
  const ms: number[] = [];
  for (let k = 0; k < runs; k++) {
    const start = performance.now();
    await fn();
    ms.push(performance.now() - start);
  }
  ms.sort((a, b) => a - b);
  process.stdout.write(
    `${label.padEnd(16)} median ${ms[runs >> 1]!.toFixed(1)} ms  min ${ms[0]!.toFixed(1)} ms\n`,
  );
}

describe('IMP-026 History / Trends / Report CPU, 10 items x 5 versions x 3 times', () => {
  it('times each screen', { timeout: 300_000 }, async () => {
    for (const days of [30, 90, 366]) {
      await time(`summaries ${days}`, () => summaries(db, circle, TO, t, days));
    }
    for (const days of [90, 366]) {
      await time(`report ${days}`, () =>
        buildReport(db, circle, addDays(TO, -(days - 1)), TO, t, 'Omar'),
      );
    }
    // Nothing worked out yet for these zones: what a first request in a fresh isolate pays for
    // the time-zone sums (the code itself is already warm here).
    for (const [days, zone] of [
      [90, 'Europe/Berlin'],
      [366, 'Europe/Paris'],
    ] as const) {
      const start = performance.now();
      await summaries(db, { ...circle, time_zone: zone }, TO, t, days);
      process.stdout.write(
        `summaries ${days} first call, new zone: ${(performance.now() - start).toFixed(1)} ms\n`,
      );
    }
  });
});
