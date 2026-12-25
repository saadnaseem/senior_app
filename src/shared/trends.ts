// 009-trends: the numbers behind the charts. Numbers only, no judgement (FR-808).
import { doseCounts, type DaySummary } from './history';
import { entryText, formatMl, formatNumber } from './measurements';
import { percent } from './report';
import { utcToLocal } from './tz';

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];

export interface BpPoint {
  takenAt: string;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  /** 004 FR-320: shown in the doctor report. */
  note?: string | null;
}

/** 012 FR-1108: the entries of one "Other" item in a range, oldest first. */
export interface CustomSeries {
  itemId: string;
  name: string;
  unit: string | null;
  /** 013 FR-1304: an as-needed medicine's doses (entries read "Given"). */
  given?: boolean;
  points: { takenAt: string; value: number | null; note: string | null }[];
}

export interface TrendsBody {
  from: string;
  to: string;
  /** Oldest first. */
  days: DaySummary[];
  bp: BpPoint[];
  custom: CustomSeries[];
}

/** FR-1108: count, average, lowest and highest of the numbered entries. */
export function seriesStats(s: CustomSeries) {
  const xs = s.points.map((p) => p.value).filter((v): v is number => v !== null);
  const lo = xs.length ? Math.min(...xs) : 0;
  const hi = xs.length ? Math.max(...xs) : 0;
  // 2 decimals, kept inside lowest and highest (IMP-180): the average of 1.125 and 1.125 was
  // printed as 1.13, above the highest.
  const round = (v: number) => Math.min(hi, Math.max(lo, Math.round(v * 100) / 100));
  return {
    count: s.points.length,
    numbers: xs.length,
    average: xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length) : null,
    median: xs.length ? round(median(xs)) : null, // 009 FR-843
    low: xs.length ? Math.min(...xs) : null,
    high: xs.length ? Math.max(...xs) : null,
  };
}

/** "4 entries · average 120 mg/dL · lowest 98 · highest 140", or "3 times done". */
export function seriesLine(s: CustomSeries): string {
  const st = seriesStats(s);
  if (st.average === null)
    return `${st.count} ${st.count === 1 ? 'time' : 'times'} ${s.given ? 'given' : 'done'}`;
  const parts = [
    `${st.count} ${st.count === 1 ? 'entry' : 'entries'}`,
    `average ${entryText(st.average, s.unit)}`,
  ];
  if (st.numbers > 2) parts.push(`median ${entryText(st.median, s.unit)}`); // FR-843
  if (st.numbers > 1)
    parts.push(`lowest ${entryText(st.low, s.unit)}`, `highest ${entryText(st.high, s.unit)}`);
  return parts.join(' · ');
}

const avg = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;

/**
 * 009 FR-843 (IMP-141): the middle value (the mean of the two middle ones for an even count), so
 * one extreme reading cannot pull it the way it pulls the average.
 */
export function median(xs: number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** FR-802. */
export function bpStats(bp: BpPoint[]) {
  return {
    count: bp.length,
    systolic: avg(bp.map((p) => p.systolic)),
    diastolic: avg(bp.map((p) => p.diastolic)),
    medianSystolic: Math.round(median(bp.map((p) => p.systolic))),
    medianDiastolic: Math.round(median(bp.map((p) => p.diastolic))),
  };
}

/** 010 FR-941 (IMP-301): morning ends at noon, evening starts at 5 PM, on Dad's clock. */
export const BP_MORNING_END = '12:00';
export const BP_EVENING_START = '17:00';

/** 010 FR-941: which part of Dad's day a reading was taken in; null from noon to 4:59 PM. */
export function bpDayPart(takenAt: string, zone: string): 'morning' | 'evening' | null {
  const { hhmm } = utcToLocal(takenAt, zone);
  return hhmm < BP_MORNING_END ? 'morning' : hhmm >= BP_EVENING_START ? 'evening' : null;
}

/**
 * 010 FR-941: count, average and median of the morning and of the evening readings. Numbers only:
 * nothing here says what a reading means (004 FR-309).
 */
export function bpDayParts(bp: BpPoint[], zone: string) {
  const of = (part: 'morning' | 'evening') =>
    bpStats(bp.filter((p) => bpDayPart(p.takenAt, zone) === part));
  return { morning: of('morning'), evening: of('evening') };
}

/** 010 FR-941: "5 readings · average 128/82 · median 127/82 mmHg", or "no readings". */
export function bpPartLine(s: ReturnType<typeof bpStats>): string {
  if (!s.count) return 'no readings';
  return `${s.count} ${s.count === 1 ? 'reading' : 'readings'} · average ${s.systolic}/${s.diastolic} · median ${s.medianSystolic}/${s.medianDiastolic} mmHg`;
}

/** All the urine sums need of a day (009 FR-803, 010 FR-906). */
type UrineDay = Pick<DaySummary, 'date' | 'urineTotalMl'>;

/**
 * FR-803: average over days that have urine entries. IMP-290: `today` (the range's last day) is
 * still filling up, so it is given on its own and never pulls the average or median down.
 */
export function urineStats(days: UrineDay[], today: string) {
  const totals = days
    .filter((d) => d.date !== today && d.urineTotalMl > 0)
    .map((d) => d.urineTotalMl);
  return {
    days: totals.length,
    averageMl: avg(totals),
    medianMl: Math.round(median(totals)),
    todayMl: days.find((d) => d.date === today)?.urineTotalMl ?? 0,
  };
}

/** FR-803: the urine chart's summary line; null when the range has no entries. */
export function urineLine(days: UrineDay[], today: string): string | null {
  const s = urineStats(days, today);
  const soFar = s.todayMl ? `${formatMl(s.todayMl)} so far today` : null;
  if (!s.days) return soFar && `${soFar}. No earlier entries in this range`;
  const parts = [
    `Average ${formatMl(s.averageMl)} a day, over the ${s.days} ${s.days === 1 ? 'day' : 'days'} with entries`,
  ];
  if (soFar) parts[0] += ' before today';
  if (s.days > 2) parts.push(`median ${formatMl(s.medianMl)}`);
  if (soFar) parts.push(soFar);
  return parts.join(' · ');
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
    percent: percent(given, due),
  };
}

export const dayShare = (d: DaySummary): number | null => {
  const { due } = doseCounts(d); // 008 FR-723: the same count as History
  return due ? d.given / due : null;
};

/** Clean axis ticks covering [lo, hi]: steps of 1, 2, 2.5 or 5 × 10^n, about `count` of them. */
/**
 * 009 FR-840 (improvements IMP-053): an axis label in the FR-332 format, shortened from 10,000
 * up ("10k", "1.5M") so it fits beside the chart.
 */
export function axisLabel(v: number, digits = 1): string {
  const a = Math.abs(v);
  if (a < 10_000) return formatNumber(v);
  const [unit, suffix] = a >= 999_950 ? [1_000_000, 'M'] : [1_000, 'k'];
  const f = 10 ** digits;
  return `${formatNumber(Math.round((v / unit) * f) / f)}${suffix}`;
}

/** FR-840: labels for a whole axis, with as few decimals as keep every tick distinct. */
export function axisLabels(ticks: number[]): string[] {
  for (const digits of [1, 2, 3]) {
    const labels = ticks.map((t) => axisLabel(t, digits));
    if (new Set(labels).size === labels.length) return labels;
  }
  return ticks.map(formatNumber);
}

/**
 * 009 FR-841 (IMP-083): the low end of a range chart. Never below 0 unless a value is, and a value
 * only just below 0 (within 2% of the span) does not drag the axis down by the padding.
 */
export function rangeFloor(min: number, max: number, pad: number): number {
  const span = Math.max(max - min, Math.abs(max), 1e-9);
  if (min >= 0 || -min <= span * 0.02) return Math.max(0, min - pad);
  return min - Math.min(pad, -min * 0.5 + span * 0.02);
}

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

/**
 * 009 FR-844: x positions at least `gap` apart, inside `lo` to `hi`, each moved as little as
 * possible and none overtaking another. When they cannot all fit, they share the width evenly.
 * `xs` is in time order.
 */
export function spreadMarks(xs: number[], lo: number, hi: number, gap: number): number[] {
  const n = xs.length;
  if (n < 2) return xs.map((x) => Math.min(hi, Math.max(lo, x)));
  const step = Math.min(gap, (hi - lo) / (n - 1));
  // Take the gaps out, then the task is "never decreasing": neighbours that cross are averaged.
  const blocks: { sum: number; count: number }[] = [];
  xs.forEach((x, i) => {
    let b = { sum: x - i * step, count: 1 };
    for (let p = blocks.at(-1); p && p.sum / p.count > b.sum / b.count; p = blocks.at(-1)) {
      b = { sum: b.sum + p.sum, count: b.count + p.count };
      blocks.pop();
    }
    blocks.push(b);
  });
  const top = hi - (n - 1) * step;
  return blocks
    .flatMap((b) => Array.from({ length: b.count }, () => b.sum / b.count))
    .map((x, i) => Math.min(top, Math.max(lo, x)) + i * step);
}

const LABEL_SPACE = 6;

/**
 * 009 FR-845: which days get a date under the chart, from the first day on: about every 7, closer
 * on a short range, further apart when `labelW` does not fit. `labelW`
 * includes the space to the next label; `centre(i)` is a day's middle.
 */
export function dateTicks(
  days: number,
  centre: (i: number) => number,
  labelW: number,
  right: number,
): number[] {
  const slot = days > 1 ? centre(1) - centre(0) : 0;
  const wanted = days > 7 ? 7 : 1;
  const step =
    [1, 2, 3, 7, 10, 14, 21, 28, 42].find((s) => s >= wanted && s * slot >= labelW) ?? days;
  const out: number[] = [];
  for (let i = 0; i < days; i += step) {
    if (i === 0 || centre(i) + (labelW - LABEL_SPACE) / 2 <= right) out.push(i);
  }
  return out;
}
