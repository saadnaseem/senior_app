import type { FieldChange } from './schedule';
// 008-history: past days, the correction window and the day's log.
import type { LogItem, Measurement } from './measurements';
import { addDays } from './tz';
import { OVERDUE_AFTER_MS, type Dose } from './today';

/** D-018: today and the 30 days before can be corrected. */
export const CORRECTION_DAYS = 30;
export const HISTORY_PAGE = 30;
/** FR-711: lines per All activity page. */
export const ACTIVITY_PAGE = 50;

export const editableFrom = (today: string): string => addDays(today, -CORRECTION_DAYS);
export const isEditable = (date: string, today: string): boolean =>
  date >= editableFrom(today) && date <= today;

/**
 * FR-720 (IMP-016): why a "Go to a day" pick cannot open, or null when it is a chart day.
 */
export function jumpProblem(
  date: string,
  start: string,
  today: string,
): 'empty' | 'before_start' | 'future' | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || addDays(date, 0) !== date) return 'empty';
  if (date < start) return 'before_start';
  if (date > today) return 'future';
  return null;
}

export interface DaySummary {
  date: string;
  total: number;
  given: number;
  skipped: number;
  notMarked: number;
  urineTotalMl: number;
  bpCount: number;
}

/** FR-702. A dose with no record counts as not marked once it is overdue (D-014), as on Today. */
export function summarize(
  date: string,
  doses: { at: string; record: { status: 'given' | 'skipped' } | null }[],
  measurements: Pick<Measurement, 'kind' | 'volumeMl'>[],
  now: number,
): DaySummary {
  let given = 0;
  let skipped = 0;
  let notMarked = 0;
  for (const d of doses) {
    if (d.record?.status === 'given') given++;
    else if (d.record?.status === 'skipped') skipped++;
    else if (Date.parse(d.at) + OVERDUE_AFTER_MS <= now) notMarked++;
  }
  return {
    date,
    total: doses.length,
    given,
    skipped,
    notMarked,
    urineTotalMl: measurements
      .filter((m) => m.kind === 'urine')
      .reduce((n, m) => n + (m.volumeMl ?? 0), 0),
    bpCount: measurements.filter((m) => m.kind === 'bp').length,
  };
}

/**
 * 008 FR-723 (IMP-071): the one way History and Trends count a day's doses. "Due" is what
 * has come round: given + skipped + not marked (as 009 FR-804). "Open" is the rest of the
 * day's doses, still ahead or due right now, which only today has.
 */
export function doseCounts(d: Pick<DaySummary, 'total' | 'given' | 'skipped' | 'notMarked'>) {
  const due = d.given + d.skipped + d.notMarked;
  return { due, open: Math.max(0, d.total - due) };
}

/**
 * FR-723 (wording IMP-087, IMP-116): "4 doses: 3 given" for a finished day; "6 doses: 3 given, 2 to
 * come" while doses are still ahead; "5 doses, none due yet"; "No doses". Skipped and not marked
 * are shown beside it.
 */
export function doseLine(d: Pick<DaySummary, 'total' | 'given' | 'skipped' | 'notMarked'>) {
  if (d.total === 0) return 'No doses';
  const { due, open } = doseCounts(d);
  const n = `${d.total} ${d.total === 1 ? 'dose' : 'doses'}`;
  if (!due) return `${n}, none due yet`;
  return open ? `${n}: ${d.given} given, ${open} to come` : `${n}: ${d.given} given`;
}

export interface ItemChoice {
  id: string;
  name: string;
  stopped: boolean;
}

/**
 * 008 FR-731 (IMP-089): "Which item" names, told apart when two items share a name: their times,
 * and "(stopped)" for a stopped one. FR-736 (IMP-278): items on the schedule first, then the stopped
 * ones that were ever `used`.
 */
export function itemChoices(
  items: { id: string; versions: { name: string; times: string[]; change: string }[] }[],
  formatTime: (hhmm: string) => string,
  used: (id: string) => boolean = () => true,
): ItemChoice[] {
  const rows = items
    .map((i) => {
      const last = i.versions.at(-1);
      const live = [...i.versions].reverse().find((v) => v.change !== 'stop');
      return {
        id: i.id,
        name: last?.name ?? '',
        times: live?.times ?? [],
        stopped: last?.change === 'stop',
      };
    })
    .filter((i) => i.name && (!i.stopped || used(i.id)));
  const key = (n: string) => n.normalize('NFC').toLocaleLowerCase('en').trim();
  const count = new Map<string, number>();
  for (const r of rows) count.set(key(r.name), (count.get(key(r.name)) ?? 0) + 1);
  return rows
    .map((r) => {
      if ((count.get(key(r.name)) ?? 0) < 2) return { id: r.id, name: r.name, stopped: r.stopped };
      const when = r.times.length ? ` · ${r.times.map(formatTime).join(', ')}` : ' · anytime';
      return {
        id: r.id,
        name: `${r.name}${when}${r.stopped ? ' (stopped)' : ''}`,
        stopped: r.stopped,
      };
    })
    .sort((a, b) => Number(a.stopped) - Number(b.stopped) || a.name.localeCompare(b.name));
}

interface LogBase {
  /** When it was done in the app (UTC ISO). */
  at: string;
  by: string;
  /** FR-705: done after the care day ended. */
  late: boolean;
}

export type LogEntry =
  | (LogBase & {
      kind: 'dose';
      /** 003 FR-216: 'retimed' is a time change; `wasGivenAt` is the old time. */
      action: 'given' | 'skipped' | 'undone' | 'retimed';
      wasGivenAt?: string | null;
      name: string;
      hhmm: string;
      givenAt: string | null;
      reason: string | null;
      reading: string | null;
    })
  | (LogBase & {
      kind: 'bp' | 'urine' | 'custom';
      /** 004 FR-312/FR-313: 'changed' is an Edit (with `was`), 'restored' an Undo of a Remove. */
      action: 'added' | 'removed' | 'changed' | 'restored';
      value: string;
      was?: string;
      takenAt: string;
    });

export interface DayBody {
  date: string;
  timeZone: string;
  now: string;
  editable: boolean;
  startDate: string;
  doses: Dose[];
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  /** 004 FR-352. */
  urineAmounts: number[];
  logs: LogItem[];
  log: LogEntry[];
}

export interface HistoryBody {
  days: DaySummary[];
  startDate: string;
  editableFrom: string;
  more: boolean;
}

/**
 * FR-701: a fresh first page joined with the older days already on screen. "More" follows the last
 * day shown: the older page's answer once one is loaded, else the fresh one's.
 */
export function mergeHistory(prev: HistoryBody | null, body: HistoryBody): HistoryBody {
  const cut = body.days.at(-1)?.date ?? '';
  const older = (prev?.days ?? []).filter((d) => d.date < cut);
  return { ...body, days: [...body.days, ...older], more: older.length ? prev!.more : body.more };
}

/** 008 FR-724 (IMP-070): a schedule change in All activity. */
export type ScheduleLine = {
  kind: 'schedule';
  at: string;
  by: string;
  late: false;
  change: 'add' | 'edit' | 'stop';
  itemName: string;
  fields: FieldChange[];
};

/** 004 FR-352: a circle setting changed by an admin, in All activity. `text` is the whole line. */
export type SettingLine = {
  kind: 'setting';
  at: string;
  by: string;
  late: false;
  text: string;
};

/** FR-711: a log line with its care day; `key` is unique per line. */
export type ActivityEntry = (LogEntry | ScheduleLine | SettingLine) & { date: string; key: string };

/** 008 FR-722 (IMP-016): narrow All activity by what, which item and who. */
export const ACTIVITY_WHAT = ['doses', 'bp', 'urine', 'other', 'schedule'] as const;
export type ActivityWhat = (typeof ACTIVITY_WHAT)[number];
export interface ActivityFilter {
  what?: ActivityWhat;
  item?: string;
  who?: string;
  /** 008 FR-725 (IMP-091): words to find in an item's name, who did it, or a note or reason. */
  q?: string;
}
/** 008 FR-725: the longest search the server takes. */
export const ACTIVITY_Q_MAX = 60;
/** Query string for a filter (and an optional cursor), e.g. "?what=doses&before=…". */
export function activityQuery(f: ActivityFilter, before?: string): string {
  const q = new URLSearchParams();
  if (f.what) q.set('what', f.what);
  if (f.item) q.set('item', f.item);
  if (f.who) q.set('who', f.who);
  if (f.q?.trim()) q.set('q', f.q.trim());
  if (before) q.set('before', before);
  const s = q.toString();
  return s ? `?${s}` : '';
}

export interface ActivityBody {
  entries: ActivityEntry[];
  timeZone: string;
  /** FR-722: the choices for the filters: items (FR-736) and everyone who has been in the circle. */
  choices: { items: ItemChoice[]; people: { id: string; name: string }[] };
  more: boolean;
  /** Pass as `before` for the next page: `<at>~<key>` of the last line. */
  next?: string;
}

export const activityCursor = (e: Pick<ActivityEntry, 'at' | 'key'>): string => `${e.at}~${e.key}`;
