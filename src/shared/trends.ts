// 009-trends: the numbers behind the charts. Numbers only, no judgement (FR-808).
import type { DaySummary } from './history';

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export interface BpPoint {
  takenAt: string;
  systolic: number;
  diastolic: number;
  pulse: number | null;
}

export interface TrendsBody {
  from: string;
  to: string;
  /** Oldest first. */
  days: DaySummary[];
  bp: BpPoint[];
}

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;

/** FR-802. */
export function bpStats(bp: BpPoint[]) {
  return {
    count: bp.length,
    systolic: avg(bp.map((p) => p.systolic)),
    diastolic: avg(bp.map((p) => p.diastolic)),
  };
}

/** FR-803: average over days that have urine entries. */
export function urineStats(days: DaySummary[]) {
  const withData = days.filter((d) => d.urineTotalMl > 0);
  return { days: withData.length, averageMl: avg(withData.map((d) => d.urineTotalMl)) };
}

/**
 * FR-804: doses due = given + skipped + not marked (doses still ahead today are not due yet).
 * `share` per day is given / due, or null when nothing was due.
 */
export function doseStats(days: DaySummary[]) {
  let given = 0;
  let skipped = 0;
  let notMarked = 0;
  for (const d of days) {
    given += d.given;
    skipped += d.skipped;
    notMarked += d.notMarked;
  }
  const due = given + skipped + notMarked;
  return {
    given,
    skipped,
    notMarked,
    due,
    percent: due ? Math.round((given / due) * 100) : 0,
  };
}

export const dayShare = (d: DaySummary): number | null => {
  const due = d.given + d.skipped + d.notMarked;
  return due ? d.given / due : null;
};

/** Clean axis ticks covering [lo, hi]: steps of 1, 2, 2.5 or 5 × 10^n, about `count` of them. */
export function niceTicks(lo: number, hi: number, count = 4): number[] {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const start = Math.floor(lo / step) * step;
  const ticks: number[] = [];
  for (let v = start; v < hi + step - 1e-9; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}
