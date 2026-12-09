// 010-report: the doctor report.
import type { ItemKind } from './schedule';
import type { BpPoint, CustomSeries } from './trends';
import { addDays } from './tz';

export const REPORT_MAX_DAYS = 366;
/** FR-921: a dose given this many minutes or more after its time is listed as late. */
export const LATE_REPORT_MIN = 60;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (d: string) => DATE_RE.test(d) && addDays(d, 0) === d;

/** FR-901: null when the range is fine, otherwise the error code. */
export function rangeProblem(
  from: string,
  to: string,
  start: string,
  today: string,
): 'invalid_input' | 'day_unknown' | null {
  if (!realDate(from) || !realDate(to) || from > to) return 'invalid_input';
  if (addDays(from, REPORT_MAX_DAYS - 1) < to) return 'invalid_input';
  if (from < start || to > today) return 'day_unknown';
  return null;
}

/**
 * FR-920 (IMP-020): what is wrong with each date field, in words, so the screen can say it under
 * that field instead of a general "Something in the form needs fixing". Empty when both are fine
 * for the server's FR-901 check (a From before the chart started is cut by FR-910, not refused).
 */
export function rangeFieldProblems(
  from: string,
  to: string,
  today: string,
): { from?: string; to?: string } {
  const p: { from?: string; to?: string } = {};
  if (!realDate(to)) p.to = 'Pick a real To date.';
  else if (to > today) p.to = "The To date can't be after today.";
  if (!realDate(from)) p.from = 'Pick a real From date.';
  else if (realDate(to) && from > to) p.from = 'Pick a From date on or before the To date.';
  else if (realDate(to) && addDays(from, REPORT_MAX_DAYS - 1) < to)
    p.from = `A report covers up to ${REPORT_MAX_DAYS} days. Pick a later From date.`;
  return p;
}

export interface ReportItem {
  itemId: string;
  name: string;
  kind: ItemKind;
  due: number;
  given: number;
  skipped: number;
  notMarked: number;
}

export interface ReportBody {
  recipientName: string;
  timeZone: string;
  from: string;
  to: string;
  generatedAt: string;
  generatedBy: string;
  items: ReportItem[];
  totals: { due: number; given: number; skipped: number; notMarked: number };
  skips: { date: string; hhmm: string; name: string; reason: string | null; by: string }[];
  /** FR-921 (review finding 8): each dose that was due and never marked. */
  notMarked: { date: string; hhmm: string; name: string; doseText: string | null }[];
  /** FR-921: each dose given more than LATE_REPORT_MIN after its time. */
  late: {
    date: string;
    hhmm: string;
    name: string;
    givenAt: string;
    minutes: number;
    by: string;
  }[];
  /** FR-922: the schedule in force at the end of the range, and the changes made within it. */
  schedule: { name: string; kind: ItemKind; doseText: string | null; times: string[] }[];
  changes: {
    date: string;
    name: string;
    change: 'add' | 'edit' | 'stop';
    doseText: string | null;
    times: string[];
  }[];
  bp: BpPoint[];
  urine: { date: string; totalMl: number; entries: number }[];
  /** 012 FR-1109. */
  custom: CustomSeries[];
}

export const percent = (given: number, due: number) => (due ? Math.round((given / due) * 100) : 0);

/** Days from `from` to `to`, both included. */
export function daysInRange(from: string, to: string): number {
  const ms = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  return Math.round((ms(to) - ms(from)) / 86_400_000) + 1;
}

export const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/**
 * FR-910: when the range the person asked for reaches before the chart started, how many days
 * the report really covers. Null when nothing was cut.
 */
export function shortenedRange(
  wantedFrom: string,
  to: string,
  start: string,
): { start: string; days: number; wanted: number } | null {
  if (wantedFrom >= start || to < start) return null;
  return { start, days: daysInRange(start, to), wanted: daysInRange(wantedFrom, to) };
}
