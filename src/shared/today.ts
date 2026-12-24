// Pure rules for today's checklist (003). Shared by the Worker, the web app and the cron sweep.
import { STAGES } from './alerts';
import type { ItemKind } from './schedule';
import { addDays, formatHHMM, localToUtc, utcToLocal } from './tz';

export const OVERDUE_AFTER_MS = 30 * 60_000; // D-014
export const REASON_MAX = 80;

export type DoseState = 'later' | 'due' | 'overdue' | 'given' | 'skipped';

export interface DoseRecord {
  id: string;
  status: 'given' | 'skipped';
  by: string;
  /** 003 FR-258: who recorded it, so undoing someone else's entry asks first. */
  byId: string;
  at: string; // when it was recorded
  givenAt: string | null;
  reason: string | null;
  /** For a BP check completed with a reading (004 FR-305), e.g. "132/84 · pulse 72". */
  reading?: string | null;
}

export interface Snooze {
  until: string;
  by: string;
}

export interface Dose {
  itemId: string;
  kind: ItemKind;
  /** 002 FR-136: an Other item kept as Exercise (its kind tag, FR-257). */
  exercise?: boolean;
  name: string;
  doseText: string | null;
  usualBy: string | null;
  /** 012: custom items with a unit ask for a number when marked. */
  unit?: string | null;
  /** 012 FR-1112. */
  range?: [number | null, number | null] | null;
  hhmm: string;
  at: string; // scheduled instant, UTC ISO
  state: DoseState;
  record: DoseRecord | null;
  snooze?: Snooze | null;
  /** This member pressed End: alarms for this dose are off on their phones. */
  muted?: boolean;
  /** 003 FR-258: the dose is open, but it was marked and then undone (the latest such entry). */
  undone?: UndoneRecord | null;
  /**
   * 003 FR-260: the dose is open, but this item was already given today at a time from its
   * earlier schedule (a time change that started now).
   */
  alsoGiven?: { hhmm: string; by: string; givenAt: string | null } | null;
  /** 003 FR-259: from yesterday, never marked, and past the alert window. */
  missed?: boolean;
  /**
   * 002 FR-139 (D-029): this dose was marked, then its time was moved here "starting now"; the
   * new time is not a second dose today. The name is the item's name after the edit.
   */
  movedTo?: { hhmm: string; name: string } | null;
  /** 002 FR-139 (IMP-285): this dose was due earlier today, then its time was moved here. First time. */
  movedFrom?: { hhmm: string; at: string } | null;
  /** 002 FR-147: the item's High-alert tick, only when someone set it (see isHighAlert). */
  highAlert?: boolean;
  /**
   * 003 FR-273 (IMP-136): for a high-alert item, who gave it last, today or yesterday, and when
   * (UTC ISO); null when it was not given in that time. Absent for other items.
   */
  lastGiven?: { by: string; at: string } | null;
}

export interface UndoneRecord {
  status: 'given' | 'skipped';
  by: string;
  /** When it was recorded. */
  at: string;
  givenAt: string | null;
  undoneBy: string;
  undoneAt: string;
}

/** FR-202. */
export function doseState(
  at: number,
  record: { status: 'given' | 'skipped' } | null,
  now: number,
): DoseState {
  if (record) return record.status;
  if (now < at) return 'later';
  if (now < at + OVERDUE_AFTER_MS) return 'due';
  return 'overdue';
}

export interface Band {
  /** 'done' (green, check) only when something was given and nothing skipped; else 'neutral'. */
  tone: 'overdue' | 'due' | 'done' | 'neutral';
  headline: string;
  detail: string | null;
  /** 003 FR-259: yesterday's doses never marked, e.g. "Not marked yesterday: Insulin 9:00 PM". */
  note?: string | null;
  /** 003 FR-269: last night's open doses when today's are the headline. */
  lastNight?: string | null;
}

const KIND_ORDER: Record<ItemKind, number> = { insulin: 0, medicine: 1, bp: 2, custom: 3 };

export function compareDoses(a: Dose, b: Dose): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return a.name.localeCompare(b.name, 'en');
}

/** FR-269: doses from last night carry their day. */
const LAST_NIGHT = Symbol('lastNight');
type Named = Dose & { [LAST_NIGHT]?: true };
const fromLastNight = (ds: Dose[]): Named[] => ds.map((d) => ({ ...d, [LAST_NIGHT]: true }));

const named = (ds: Named[]) => {
  const parts = ds.map(
    (d) => `${d.name} ${formatHHMM(d.hhmm)}${d[LAST_NIGHT] ? ' last night' : ''}`,
  );
  return parts.length <= 2
    ? parts.join(' and ')
    : `${parts.slice(0, 2).join(', ')} and ${parts.length - 2} more`;
};

/**
 * FR-207: one sentence that says whether the person cared for is OK. FR-230: `yesterday`'s doses
 * (FR-217) count only while still open; "Next" is the earliest dose to come, in any input order.
 * FR-259: yesterday's doses past the alert window and never marked are not an alarm, but the band
 * says so on its own line and is never green while they stay. FR-261: with something overdue,
 * what is also due now is named too.
 */
export function band(today: Dose[], yesterday: Dose[] = []): Band {
  const b = bandWithout(today, yesterday);
  const missed = yesterday.filter((d) => d.missed && !d.record);
  if (!missed.length) return b;
  // FR-259: never green while one stays unmarked.
  return {
    ...b,
    tone: b.tone === 'done' ? 'neutral' : b.tone,
    note: `Not marked yesterday: ${named(missed)}`,
  };
}

function bandWithout(today: Dose[], yesterday: Dose[]): Band {
  // FR-269: last night's open doses are named with their day and never counted as today's.
  const open = fromLastNight(
    yesterday.filter((d) => !d.missed && (d.state === 'due' || d.state === 'overdue')),
  );
  const overdueToday = today.filter((d) => d.state === 'overdue');
  const overdueNight = open.filter((d) => d.state === 'overdue');
  const due: Named[] = [
    ...open.filter((d) => d.state === 'due'),
    ...today.filter((d) => d.state === 'due'),
  ];
  const nightLine = (ds: Named[]) =>
    ds.length === 1
      ? `${named(ds)} is overdue`
      : `${ds.length} overdue from last night: ${named(ds)}`;
  if (overdueToday.length || overdueNight.length) {
    const headline = overdueToday.length
      ? overdueToday.length === 1
        ? `${named(overdueToday)} is overdue`
        : `${overdueToday.length} overdue: ${named(overdueToday)}`
      : nightLine(overdueNight);
    const b: Band = {
      tone: 'overdue',
      headline,
      detail: due.length
        ? `Also due now: ${named(due)}`
        : overdueToday.length + overdueNight.length > 1
          ? 'Give each one and tap Given, or tap Skip with a reason.'
          : 'Give it and tap Given, or tap Skip with a reason.',
    };
    if (overdueToday.length && overdueNight.length) {
      b.lastNight =
        overdueNight.length === 1
          ? `From last night: ${named(overdueNight)} is overdue`
          : `From last night: ${named(overdueNight)} are overdue`;
    }
    return b;
  }
  if (due.length) {
    return {
      tone: 'due',
      headline: `Due now: ${named(due)}`,
      detail: null,
    };
  }
  const next = today.filter((d) => d.state === 'later').sort(compareDoses)[0];
  const detail = next ? `Next: ${next.name} at ${formatHHMM(next.hhmm)}` : null;
  if (!today.length) return { tone: 'neutral', headline: 'Nothing scheduled today', detail: null };
  const given = today.filter((d) => d.state === 'given').length;
  const skipped = today.filter((d) => d.state === 'skipped').length;
  // IMP-004: green means "given", so an empty, not-yet or skipped day is never green.
  // FR-207 (IMP-127): never "Done" or "All" when nothing was given.
  if (skipped) {
    const headline = !given
      ? `${next ? 'No doses given yet' : 'No doses given today'} · ${skipped} skipped`
      : `${next ? 'So far ' : ''}${given} of ${given + skipped} given · ${skipped} skipped`;
    return { tone: 'neutral', headline, detail };
  }
  if (!given) return { tone: 'neutral', headline: 'Nothing due yet', detail };
  return {
    tone: 'done',
    headline: next ? 'All given so far today' : 'All given today',
    detail,
  };
}

/** FR-231 (IMP-051): the quick skip reasons, with the circle's recipient name. */
export const quickReasons = (name: string) => [
  `${name} refused`,
  'Doctor said to hold it',
  'Not needed today',
];

/** FR-231: the band's screen-reader label. */
export const bandLabel = (name: string) => `How ${name} is doing today`;

/** 003 FR-218: how early or late counts as "check first". */
export const EARLY_CONFIRM_MIN = 15;
export const LATE_CONFIRM_MIN = 60;

/**
 * FR-218 (improvements IMP-012): marking a dose this far from its time asks first.
 * Null when it is close enough to just mark.
 */
export function markTiming(
  at: number,
  now: number,
): { kind: 'early' | 'late'; minutes: number } | null {
  const diff = Math.round((now - at) / 60_000);
  if (diff <= -EARLY_CONFIRM_MIN) return { kind: 'early', minutes: -diff };
  if (diff >= LATE_CONFIRM_MIN) return { kind: 'late', minutes: diff };
  return null;
}

/**
 * FR-218 (audit 2026-12-10): a Given record that was this far from the dose's time says so on
 * its row (" · 20 minutes early", " · 1 hour 5 minutes late"), by the same limits that ask first.
 */
export function timingText(doseAt: string, givenAt: string): string {
  const t = markTiming(Date.parse(doseAt), Date.parse(givenAt));
  return t ? ` · ${durationText(t.minutes)} ${t.kind}` : '';
}

/** 003 FR-284: a phone's clock may run this far ahead of the server's. */
const CLOCK_SLACK_MS = 60_000;
/** 003 FR-284: how far before its dose a picked given time may be, once the dose's time is past. */
const PICKED_EARLY_MS = 12 * 60 * 60_000;
/** 003 FR-284 (IMP-291): always allowed, also across midnight. */
const PICKED_ACROSS_MS = 2 * 60 * 60_000;

/** What the given-time rule needs of a dose: its time, and its first time if it was moved. */
type DoseTimes = Pick<Dose, 'at' | 'movedFrom'>;
const firstTime = (d: DoseTimes) => Date.parse(d.movedFrom?.at ?? d.at);

const NOT_YET = 'That time has not happened yet.';
const TOO_EARLY = 'That is more than 12 hours before the dose.';

/**
 * 003 FR-284 (IMP-252, IMP-291): why a picked given time is refused for a dose of care day `date`,
 * or null when it is accepted. The sheets and the server both ask this, so they never disagree.
 * Not in the future; not before its care day, nor (once the dose is past) more than 12 hours
 * before it, which is a time picked on the wrong day; but always back to 2 hours before it, across
 * midnight. A moved dose counts from its first time (002 FR-139): it may have been given then.
 */
export function givenAtProblem(
  dose: DoseTimes,
  date: string,
  givenAt: number,
  zone: string,
  now: number,
): string | null {
  if (Number.isNaN(givenAt)) return 'Pick a time.';
  if (givenAt > now + CLOCK_SLACK_MS) return NOT_YET;
  const first = firstTime(dose);
  const dayStart = localToUtc(date, '00:00', zone);
  const earliest =
    now < Date.parse(dose.at) ? dayStart : Math.max(dayStart, first - PICKED_EARLY_MS);
  if (givenAt >= Math.min(earliest, first - PICKED_ACROSS_MS)) return null;
  return givenAt < first - PICKED_EARLY_MS ? TOO_EARLY : 'That is too long before the dose.';
}

/**
 * 003 FR-284: the instant a clock time means for a dose of care day `date`, and the day it falls
 * on: of the evening before, the day and the day after, the allowed one nearest the dose. So
 * 12:30 AM for last night's 10:00 PM dose is the day after. For a moved dose, any time between its
 * first time and its time now is nearest.
 */
export function givenInstant(
  dose: DoseTimes,
  date: string,
  hhmm: string,
  zone: string,
  now: number,
): { at: string; date: string; error?: undefined } | { error: string; at?: undefined } {
  const [first, last] = [firstTime(dose), Date.parse(dose.at)];
  const away = (t: number) => Math.max(first - t, t - last, 0);
  const days = [0, -1, 1].map((n) => {
    const day = addDays(date, n);
    const t = localToUtc(day, hhmm, zone);
    return { day, t, problem: givenAtProblem(dose, date, t, zone, now) };
  });
  const best = days.filter((d) => !d.problem).sort((a, b) => away(a.t) - away(b.t))[0];
  if (best) return { at: new Date(best.t).toISOString(), date: best.day };
  // Why not: the dose's own day decides, unless the same clock time is still to come today.
  const [own, , next] = days;
  if (own!.problem === TOO_EARLY && next!.day === utcToLocal(now, zone).date)
    return {
      error:
        'That time has not happened yet today. On the day of the dose it is more than 12 hours too early.',
    };
  return { error: own!.problem! };
}

/**
 * 003 FR-275 (D-030): a dose marked given this late gets the one-tap "on time" choice. Same
 * threshold as an early dose asking first (FR-218).
 */
export const ON_TIME_AFTER_MIN = EARLY_CONFIRM_MIN;
export function offerOnTime(doseAt: string, givenAt: string): boolean {
  return Date.parse(givenAt) - Date.parse(doseAt) >= ON_TIME_AFTER_MIN * 60_000;
}

/**
 * 003 FR-276 (D-030): whether "Give all" may mark this open dose with the others at its time. Only
 * a medicine or an Other item with nothing to enter; never insulin or other high-alert medicine,
 * a BP check, an item that needs a number, or a dose given before (undone, or at an earlier time).
 */
export function canGiveAll(d: Dose): boolean {
  if (d.record || d.missed || d.alsoGiven || d.undone?.status === 'given') return false;
  if (isHighAlert(d)) return false;
  if (d.kind === 'custom') return !d.unit;
  return d.kind === 'medicine';
}

/** 005 FR-402: the last alert goes out this long after the dose's time. */
const LAST_ALERT_MS = STAGES.at(-1)! * 60_000;

/**
 * 005 FR-408 (IMP-277): whether alerts for this open dose may still go out, so Snooze and End do
 * something: from its time until its last alert, or until a snooze still running then ends.
 */
export function isRinging(d: Dose, now: number): boolean {
  if (d.record || d.missed) return false;
  const late = now - Date.parse(d.at);
  if (late < 0) return false;
  return late <= LAST_ALERT_MS || (d.snooze ? Date.parse(d.snooze.until) > now : false);
}

/** One dose, wherever it is listed: the same item can have several in a day. */
export const doseKey = (d: { itemId: string; at: string }) => `${d.itemId}|${d.at}`;

/** FR-264: what needs doing now (0 overdue, 1 due) leads; 2 is the rest, in time order. */
export function doseRank(d: Dose): 0 | 1 | 2 {
  if (d.missed || d.record) return 2;
  return d.state === 'overdue' ? 0 : d.state === 'due' ? 1 : 2;
}

/** FR-276: the open doses at one time that Give all marks. */
export const giveAllDoses = (doses: Dose[], at: string) =>
  doses.filter((d) => d.at === at && canGiveAll(d));

/**
 * FR-276: the rows that carry a "Give all" button: the first of each time with 2 or more doses
 * that can go together, once due (not well early, FR-218). `doses` in the order shown.
 */
export function giveAllRows(doses: Dose[], now: number): Set<string> {
  const rows = [...new Set(doses.map((d) => d.at))].flatMap((at) => {
    const all = giveAllDoses(doses, at);
    return all.length >= 2 && markTiming(Date.parse(at), now)?.kind !== 'early' ? [all[0]!] : [];
  });
  return new Set(rows.map(doseKey));
}

/** FR-218, FR-258, FR-260: Given asks first: well early or late, undone before, already given. */
export const givenAsks = (d: Dose, now: number): boolean =>
  Boolean(markTiming(Date.parse(d.at), now) || d.alsoGiven || d.undone?.status === 'given');

const UNDO_ASK_MS = 5 * 60_000;
/** FR-258: undoing someone else's entry, or one older than 5 minutes, asks first. */
export const undoAsks = (r: DoseRecord, meId: string, now: number): boolean =>
  r.byId !== meId || now - Date.parse(r.at) > UNDO_ASK_MS;

/** "20 minutes", "1 hour 5 minutes", "3 hours". */
export function durationText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (!h) return part(m, 'minute');
  return m ? `${part(h, 'hour')} ${part(m, 'minute')}` : part(h, 'hour');
}

/**
 * 003 FR-221: put a dose the server just returned into Today's data straight away,
 * in today's list or yesterday's open ones. Returns null when the dose is not on screen
 * (the background refresh then brings it).
 */
export function withDose<T extends { doses: Dose[]; yesterday?: { doses: Dose[] } | null }>(
  body: T,
  dose: Dose,
): T | null {
  const same = (d: Dose) => d.itemId === dose.itemId && Date.parse(d.at) === Date.parse(dose.at);
  const swap = (list: Dose[]) => list.map((d) => (same(d) ? { ...d, ...dose } : d));
  if (body.doses.some(same)) return { ...body, doses: swap(body.doses) };
  if (body.yesterday?.doses.some(same))
    return { ...body, yesterday: { ...body.yesterday, doses: swap(body.yesterday.doses) } };
  return null;
}

/** 002 FR-147 (IMP-287): the word insulin, and the brand names people type instead of it. */
const HIGH_ALERT_NAME =
  /insulin|lantus|humalog|novorapid|novolog|basaglar|tresiba|toujeo|apidra|levemir/i;

/**
 * 003 FR-273 (IMP-136): items where a second dose by mistake can do real harm: the item's own
 * High-alert tick when it is set (002 FR-147), else insulin items and names that say insulin.
 */
export function isHighAlert(d: {
  kind: string;
  name: string;
  highAlert?: boolean | null;
}): boolean {
  return d.highAlert ?? (d.kind === 'insulin' || HIGH_ALERT_NAME.test(d.name));
}

/**
 * 003 FR-273: the latest live Given record of this item among the doses given (today's and
 * yesterday's full lists), or null.
 */
export function lastGivenOf(itemId: string, doses: Dose[]): { by: string; at: string } | null {
  let best: { by: string; at: string } | null = null;
  for (const d of doses) {
    const r = d.record;
    if (d.itemId !== itemId || r?.status !== 'given') continue;
    const at = r.givenAt ?? r.at;
    if (!best || Date.parse(at) > Date.parse(best.at)) best = { by: r.by, at };
  }
  return best;
}
