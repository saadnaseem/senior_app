import type { AsNeededLimits } from './asNeeded';
// 010-report: the doctor report.
import { compareRows, versionAt, type ItemKind, type ItemVersion } from './schedule';
import type { BpPoint, CustomSeries } from './trends';
import { addDays } from './tz';

export const REPORT_MAX_DAYS = 366;
/** FR-921: a dose given this many minutes or more after its time is listed as late. */
export const LATE_REPORT_MIN = 60;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const realDate = (d: string) => DATE_RE.test(d) && addDays(d, 0) === d;
/** 008 FR-732 (IMP-143): a YYYY-MM-DD that is a real calendar date ("2026-02-31" is not). */
export const realCareDate = realDate;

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
  /** FR-934: the item's first and stop care dates, sent only when two rows share a name. */
  addedOn?: string;
  stoppedOn?: string | null;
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
  schedule: {
    name: string;
    kind: ItemKind;
    doseText: string | null;
    times: string[];
    /** 013: an as-needed medicine's limits. */
    asNeeded?: AsNeededLimits | null;
  }[];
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

/** IMP-180: whole percent, but never "100%" with a dose missed, nor "0%" with one given. */
export const percent = (given: number, due: number) => {
  if (!due) return 0;
  const p = Math.round((given / due) * 100);
  if (given < due && p >= 100) return 99;
  if (given > 0 && p <= 0) return 1;
  return p;
};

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

const utcDay = (date: string) =>
  new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)));

/** FR-932: the report's one date format, "Wed, Dec 9, 2026", for a care date. */
export function reportDate(date: string): string {
  return utcDay(date).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** FR-934: "Dec 9" for a care date. */
const monthDay = (date: string) =>
  utcDay(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/**
 * FR-932: the zone in words ("Pacific Time"), from the browser's generic zone name; the IANA id
 * when the browser has no name for it or does not know the zone.
 */
export function zoneLabel(zone: string, at: Date = new Date()): string {
  try {
    const name = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    return name && !/^GMT/.test(name) ? name : zone;
  } catch {
    return zone;
  }
}

/**
 * FR-934: a note for each Doses-by-item row whose name another row shares, keyed by itemId:
 * "(stopped Dec 9)" for a stopped item, otherwise "(added Dec 7)"; notes that still match get a
 * number. Rows with a unique name get none.
 */
export function sameNameNotes(
  items: Pick<ReportItem, 'itemId' | 'name' | 'addedOn' | 'stoppedOn'>[],
): Map<string, string> {
  const notes = new Map<string, string>();
  const groups = new Map<string, typeof items>();
  for (const i of items) {
    const k = i.name.trim().toLocaleLowerCase();
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const raw = group.map((i) =>
      i.stoppedOn
        ? `stopped ${monthDay(i.stoppedOn)}`
        : i.addedOn
          ? `added ${monthDay(i.addedOn)}`
          : '',
    );
    const seen = new Map<string, number>();
    group.forEach((i, n) => {
      const dup = raw.filter((r) => r === raw[n]).length > 1;
      const k = (seen.get(raw[n]!) ?? 0) + 1;
      seen.set(raw[n]!, k);
      const text = dup ? [raw[n], `#${k}`].filter(Boolean).join(', ') : raw[n]!;
      notes.set(i.itemId, `(${text})`);
    });
  }
  return notes;
}

/** 010 FR-935 (IMP-129): report lists run by care date, then by the dose's clock time. */
export function byDateTime(a: { date: string; hhmm: string }, b: { date: string; hhmm: string }) {
  return a.date.localeCompare(b.date) || a.hhmm.localeCompare(b.hhmm);
}

/** FR-938 (IMP-303): one line of the printed medicine list. */
export interface MedicineListItem {
  itemId: string;
  name: string;
  kind: 'insulin' | 'medicine';
  doseText: string | null;
  times: string[];
  /** 013: an as-needed medicine's limits; null for one with set times. */
  asNeeded: AsNeededLimits | null;
  /** FR-939: the latest dose marked given, never a skipped, undone or removed one. */
  lastGivenAt: string | null;
}

export interface MedicineListBody {
  recipientName: string;
  timeZone: string;
  generatedAt: string;
  generatedBy: string;
  items: MedicineListItem[];
}

/** FR-938: boxes for an as-needed medicine with no daily limit. */
export const AS_NEEDED_BOXES = 4;

/** FR-938: how many empty boxes an item gets: one per time, or per dose its daily limit allows. */
export const tickBoxes = (i: Pick<MedicineListItem, 'times' | 'asNeeded'>): number =>
  i.asNeeded ? (i.asNeeded.maxPerDay ?? AS_NEEDED_BOXES) : i.times.length;

/**
 * FR-938, FR-939: the insulins and medicines in force at `t`, in the Schedule's order, as-needed
 * ones last. Stopped items, BP checks and Other items are left out.
 */
export function medicineList(
  items: { id: string; kind: ItemKind; versions: ItemVersion[] }[],
  lastGiven: ReadonlyMap<string, string>,
  t: number,
): MedicineListItem[] {
  const list: MedicineListItem[] = [];
  for (const item of items) {
    if (item.kind !== 'insulin' && item.kind !== 'medicine') continue;
    const v = versionAt(item.versions, t);
    if (!v || (!v.times.length && !v.asNeeded)) continue;
    list.push({
      itemId: item.id,
      name: v.name,
      kind: item.kind,
      doseText: v.doseText,
      times: v.times,
      asNeeded: v.asNeeded ?? null,
      lastGivenAt: lastGiven.get(item.id) ?? null,
    });
  }
  const first = (i: MedicineListItem) => [...i.times].sort()[0] ?? '99:99';
  return list.sort((a, b) => compareRows({ ...a, hhmm: first(a) }, { ...b, hhmm: first(b) }));
}
