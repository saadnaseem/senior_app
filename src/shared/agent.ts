// 014 (D-034): what an AI assistant reads and is told. Pure; used by the MCP server.
import { z } from 'zod';
import type { LogItem, Measurement } from './measurements';
import { realCareDate } from './report';
import { isInstant } from './schemas';
import { canGiveAll, isHighAlert, type Dose } from './today';
import {
  addDays,
  careDate,
  formatHHMM,
  isValidHHMM,
  localToUtc,
  localToUtcPast,
  utcToLocal,
} from './tz';

/** FR-1405: one connected assistant, as Family → AI assistants shows it. */
export interface AgentConnection {
  id: string;
  clientName: string;
  memberName: string;
  mine: boolean;
  connectedAt: string;
  /** Null until its first tool call. */
  lastUsedAt: string | null;
}

/** GET /api/agents. */
export interface AgentSettings {
  enabled: boolean;
  connections: AgentConnection[];
}

/** FR-1401. */
export const agentSettingBody = z.object({ enabled: z.boolean() });

export interface AgentDose {
  name: string;
  doseText: string | null;
  kind: string;
  /** Dad's local time, "08:00". */
  time: string;
  status: 'later' | 'due' | 'overdue' | 'given' | 'skipped';
  by?: string;
  /** Dad's local time it was given, "08:05". */
  givenAt?: string;
  /** 003 FR-276: can be marked as part of a time or a period (014 FR-1414). */
  canMarkInGroup: boolean;
  highAlert: boolean;
  /** 012: needs a number when marked. */
  unit?: string;
}

export interface AgentReading {
  time: string;
  by: string;
  value: string;
  note?: string;
}

/** 013, for the assistant: an as-needed medicine's limits and how it stands. */
export interface AgentAsNeeded {
  doseText: string | null;
  /** Null: no limit set. */
  minHoursApart: number | null;
  maxPerDay: number | null;
  /** The last dose in the 24 hours before now (or before that day's end), or null. */
  lastGiven: { date: string; time: string; by: string } | null;
  givenThatDay: number;
  limitReached: boolean;
  /** Today only, and only while a limit stands in the way: local "2026-12-15 18:10". */
  nextAllowed?: string;
}

export interface AgentDay {
  recipient: string;
  timeZone: string;
  date: string;
  isToday: boolean;
  /** Dad's local time now, "09:42". */
  localTimeNow: string;
  doses: AgentDose[];
  bp: AgentReading[];
  urine: AgentReading[];
  urineTotalMl: number;
  other: {
    name: string;
    unit: string | null;
    asNeeded: AgentAsNeeded | null;
    entries: AgentReading[];
  }[];
}

function local(instant: string, zone: string): string {
  return utcToLocal(instant, zone).hhmm;
}

function reading(m: Measurement, zone: string, value: string): AgentReading {
  return { time: local(m.takenAt, zone), by: m.by, value, ...(m.note ? { note: m.note } : {}) };
}

/** FR-1411: last dose, limits and the next allowed time of an as-needed medicine. */
function asNeededFor(
  l: LogItem,
  day: { date: string; isToday: boolean; now: number; zone: string },
): AgentAsNeeded | null {
  if (!l.asNeeded) return null;
  const { gapHours, maxPerDay, recent } = l.asNeeded;
  const last = [...recent].sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt))[0];
  const at = last && utcToLocal(last.takenAt, day.zone);
  const limitReached = maxPerDay !== null && l.entries.length >= maxPerDay;
  // Both limits have to allow it: the gap since the last dose, and a new day once the day is full.
  const next = Math.max(
    last && gapHours !== null ? Date.parse(last.takenAt) + gapHours * 3_600_000 : 0,
    limitReached ? localToUtc(addDays(day.date, 1), '00:00', day.zone) : 0,
  );
  const free = utcToLocal(next, day.zone);
  return {
    doseText: l.doseText ?? null,
    minHoursApart: gapHours,
    maxPerDay,
    lastGiven: last && at ? { date: at.date, time: at.hhmm, by: last.by } : null,
    givenThatDay: l.entries.length,
    limitReached,
    ...(day.isToday && next > day.now ? { nextAllowed: `${free.date} ${free.hhmm}` } : {}),
  };
}

/** 014 FR-1411. */
export function agentDay(input: {
  recipient: string;
  zone: string;
  date: string;
  now: number;
  doses: Dose[];
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  logs: LogItem[];
}): AgentDay {
  const { zone } = input;
  const isToday = input.date === careDate(input.now, zone);
  return {
    recipient: input.recipient,
    timeZone: zone,
    date: input.date,
    isToday,
    localTimeNow: local(new Date(input.now).toISOString(), zone),
    doses: input.doses.map((d) => ({
      name: d.name,
      doseText: d.doseText,
      kind: d.exercise ? 'exercise' : d.kind === 'custom' ? 'other' : d.kind,
      time: d.hhmm,
      status: d.state,
      ...(d.record ? { by: d.record.by } : {}),
      ...(d.record?.givenAt ? { givenAt: local(d.record.givenAt, zone) } : {}),
      canMarkInGroup: canGiveAll(d),
      highAlert: isHighAlert(d),
      ...(d.unit ? { unit: d.unit } : {}),
    })),
    bp: input.bp.map((m) =>
      reading(m, zone, `${m.systolic}/${m.diastolic}${m.pulse ? ` pulse ${m.pulse}` : ''}`),
    ),
    urine: input.urine.map((m) => reading(m, zone, `${m.volumeMl} mL`)),
    urineTotalMl: input.urineTotalMl,
    other: input.logs.map((l) => ({
      name: l.name,
      unit: l.unit,
      asNeeded: asNeededFor(l, { date: input.date, isToday, now: input.now, zone }),
      entries: l.entries.map((m) =>
        reading(m, zone, m.value == null ? 'done' : `${m.value}${l.unit ? ` ${l.unit}` : ''}`),
      ),
    })),
  };
}

/** 014 FR-1430: the one plain line for the member, for any person and any day. */
export function agentDaySummary(day: AgentDay): string {
  const open = day.doses.filter((d) => d.status === 'due' || d.status === 'overdue');
  const done = day.doses.filter((d) => d.status === 'given' || d.status === 'skipped').length;
  const names = open.map((d) => `${d.name} ${formatHHMM(d.time)}`).join(', ');
  const parts = [
    day.isToday
      ? `${day.recipient}, today ${day.date}, ${formatHHMM(day.localTimeNow)} local time (${day.timeZone}).`
      : `${day.recipient}, ${day.date} (${day.timeZone}).`,
    `${done} of ${day.doses.length} doses marked.`,
    open.length
      ? `${day.isToday ? 'Waiting' : 'Not marked'}: ${names}.`
      : day.isToday
        ? 'Nothing due now.'
        : '',
    ...day.other.map((o) => asNeededLine(o.name, o.asNeeded, day)),
    `Urine ${day.isToday ? 'today' : 'that day'} ${day.urineTotalMl} mL.`,
  ];
  return parts.filter(Boolean).join(' ');
}

/** "Panadol (as needed): last given 2:10 PM by Ayesha, next from 6:10 PM." Nothing if not given. */
function asNeededLine(name: string, a: AgentAsNeeded | null, day: AgentDay): string {
  if (!a?.lastGiven) return '';
  const when = (date: string, hhmm: string) =>
    date === day.date ? formatHHMM(hhmm) : `${date} ${formatHHMM(hhmm)}`;
  const [date = '', time = ''] = a.nextAllowed?.split(' ') ?? [];
  return [
    `${name} (as needed): last given ${when(a.lastGiven.date, a.lastGiven.time)} by ${a.lastGiven.by}`,
    a.limitReached ? `, daily limit of ${a.maxPerDay} reached` : '',
    a.nextAllowed ? `, next from ${when(date, time)}` : '',
    '.',
  ].join('');
}

/** FR-1420: names compared without case or extra spaces. */
const nameKey = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

export type ItemMatch<T> = { item: T } | { item?: undefined; none: boolean; names: string[] };

/**
 * FR-1420: the one item a spoken name means. An exact name wins; otherwise the one item whose
 * name contains every word. The item's dose text after the name is ignored ("Metformin 500 mg").
 * `items` are the ones in force: a stopped item is never offered.
 */
export function matchItem<T extends { name: string; doseText?: string | null }>(
  said: string,
  items: T[],
): ItemMatch<T> {
  const q = nameKey(said);
  const names = items.map((i) => i.name);
  if (!q) return { none: true, names };
  const bare = (i: T) => {
    const dose = nameKey(i.doseText ?? '');
    return dose && q.endsWith(` ${dose}`) ? q.slice(0, -dose.length - 1) : q;
  };
  const exact = items.filter((i) => nameKey(i.name) === bare(i));
  if (exact.length === 1) return { item: exact[0]! };
  const close = exact.length
    ? exact
    : items.filter((i) => {
        const name = nameKey(i.name);
        return bare(i)
          .split(' ')
          .every((word) => name.includes(word));
      });
  if (close.length === 1) return { item: close[0]! };
  return close.length ? { none: false, names: close.map((i) => i.name) } : { none: true, names };
}

/** FR-1420: "'pills' could be Metformin, Amlodipine. Name one." */
export function matchProblem(said: string, m: { none: boolean; names: string[] }): string {
  const short = [...said.replace(/\s+/g, ' ').trim()].slice(0, 60).join('');
  if (!short)
    return m.names.length
      ? `Name the item. The items are: ${m.names.join(', ')}.`
      : 'There are no items to log yet; add one in the app.';
  const quoted = `'${short}'`;
  if (!m.none) return `${quoted} could be ${m.names.join(', ')}. Name one.`;
  return m.names.length
    ? `No item is called ${quoted}. The items are: ${m.names.join(', ')}.`
    : `No item is called ${quoted}. There are no items to log yet; add one in the app.`;
}

const LOCAL_TIME = /^(?:(\d{4}-\d{2}-\d{2})[ T])?(\d{1,2}):(\d{2})$/;
/** A minute of slack for a clock that runs ahead, as the app's own sheets have. */
const AHEAD_MS = 60_000;

/**
 * FR-1421: the instant a `time` means. Nothing (or "now") is now; a full instant carries its own
 * zone; "HH:MM" and "YYYY-MM-DD HH:MM" are read in the care recipient's zone. Later than now is
 * refused. How far back a time may be is the caller's rule (D-018).
 */
export function agentTime(
  time: string | null | undefined,
  day: { zone: string; now: number; recipient: string },
): { at: number } | { problem: string } {
  const { zone, now, recipient } = day;
  const said = (time ?? '').trim();
  if (!said || said.toLowerCase() === 'now') return { at: now };
  let at: number;
  const local = LOCAL_TIME.exec(said);
  if (local) {
    const date = local[1] ?? careDate(now, zone);
    const hhmm = `${local[2]!.padStart(2, '0')}:${local[3]}`;
    if (!realCareDate(date) || !isValidHHMM(hhmm)) return { problem: timeHelp(recipient) };
    at = localToUtcPast(date, hhmm, zone, now);
  } else if (said.length <= 40 && isInstant(said)) {
    at = Date.parse(said);
  } else {
    return { problem: timeHelp(recipient) };
  }
  if (at > now + AHEAD_MS) {
    const then = utcToLocal(at, zone);
    const here = utcToLocal(now, zone);
    const on = then.date === here.date ? '' : `${then.date} `;
    return {
      problem: `${on}${formatHHMM(then.hhmm)} is later than now in ${recipient}'s time (${formatHHMM(here.hhmm)}).`,
    };
  }
  return { at: Math.min(at, now) };
}

const timeHelp = (recipient: string) =>
  `Give the time as HH:MM on a 24-hour clock in ${recipient}'s time, as YYYY-MM-DD HH:MM for an earlier day, or as a full time with its zone, like 2026-12-24T08:15:00+05:00.`;

/** FR-1430: what a write tool answers: the facts of the one entry it saved or removed. */
export interface AgentEntry {
  /** `saved` or `removed` is true only when the chart changed. */
  saved: boolean;
  removed: boolean;
  dryRun: boolean;
  /** The reference `undo_entry` takes; null for a dry run. */
  entry: string | null;
  kind: 'urine' | 'bp' | 'other';
  /** "Urine", "BP", or the Other item's name. */
  name: string;
  /** "200 mL", "130/85 pulse 72", "110 mg/dL", "done". */
  value: string;
  /** The care recipient's local date and time of the reading. */
  date: string;
  time: string;
  timeZone: string;
  /** D-018: logged after its day ended. */
  addedLater: boolean;
  /** FR-1431: "Saad via Claude". */
  by: string;
  note?: string;
  /** Urine: that day's total after this call (as it would be, for a dry run). */
  urineTotalMl?: number;
  /** 004 FR-334, FR-335: far from usual readings; worth reading back to the person. */
  checkNumber?: boolean;
  /** 004 FR-340: at or above the family's own BP limit, "180/110". */
  atOrOverLimit?: string;
}

/** 014 FR-1430: "Saved: urine 200 mL at 9:42 AM (Dad's time). Today's total 650 mL." */
export function agentEntryLine(
  e: AgentEntry,
  action: 'log' | 'undo',
  recipient: string,
  today: string,
): string {
  const undo = action === 'undo';
  const lead = e.dryRun
    ? `Not ${undo ? 'removed' : 'saved'} (dry run). Would ${undo ? 'remove' : 'save'}:`
    : undo
      ? 'Removed:'
      : 'Saved:';
  const what =
    e.kind === 'urine'
      ? `urine ${e.value}`
      : e.kind === 'bp'
        ? `BP ${e.value}`
        : `${e.name} ${e.value}`;
  const day = e.date === today ? '' : ` on ${e.date}`;
  const total =
    e.urineTotalMl === undefined
      ? ''
      : ` ${e.date === today ? "Today's total" : `Total on ${e.date}`}${e.dryRun ? ' would be' : ''} ${e.urineTotalMl} mL.`;
  return [
    `${lead} ${what} at ${formatHHMM(e.time)}${day} (${recipient}'s time)${e.addedLater && !undo ? ', added later' : ''}.`,
    total,
    e.checkNumber && !undo ? ' That is far from usual readings: check the number.' : '',
    e.atOrOverLimit && !undo ? ` At or above the family's alert limit (${e.atOrOverLimit}).` : '',
  ].join('');
}
