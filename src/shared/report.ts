// 010-report: the doctor report.
import type { ItemKind } from './schedule';
import type { BpPoint, CustomSeries } from './trends';
import { addDays } from './tz';

export const REPORT_MAX_DAYS = 366;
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
  bp: BpPoint[];
  urine: { date: string; totalMl: number; entries: number }[];
  /** 012 FR-1109. */
  custom: CustomSeries[];
}

export const percent = (given: number, due: number) => (due ? Math.round((given / due) * 100) : 0);
