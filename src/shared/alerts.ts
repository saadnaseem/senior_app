// Reminder and escalation rules (005). Pure, so the cron sweep and the tests share them.
import { formatHHMM } from './tz';

const MIN = 60_000;
/** Minutes after the dose time: reminder at 0, family alert at 30 (D-014), then every 15 until 2 h. */
export const STAGES = [0, 30, 45, 60, 75, 90, 105, 120];
export const SNOOZE_MIN = 10;
/** How far back the sweep looks for open doses. */
export const HORIZON_MS = (STAGES[STAGES.length - 1]! + 5) * MIN;

/** FR-409: a stage whose delivery failed is retried, at most this many attempts in all ... */
export const RETRY_ATTEMPTS = 3;
/** ... and only within this long of the first attempt. */
export const RETRY_MS = 10 * MIN;

/** 005 FR-413: the last stage (2 hours late) is the last alert a dose gets. */
const isLast = (minutesLate: number) => minutesLate >= STAGES[STAGES.length - 1]!;

/** 005 NFR-403 (IMP-239): this long after the last finished sweep, reminders may not be working. */
export const SWEEP_STALE_MS = 5 * MIN;

/** Milliseconds since the last finished sweep; null when none has ever run. */
export function sweepAgeMs(lastSweepAt: string | null, now: number): number | null {
  return lastSweepAt === null ? null : Math.max(0, now - Date.parse(lastSweepAt));
}

/** The same in whole minutes, as `/api/today` and `/api/health` carry it. */
export function sweepAgeMin(lastSweepAt: string | null, now: number): number | null {
  const ms = sweepAgeMs(lastSweepAt, now);
  return ms === null ? null : Math.floor(ms / MIN);
}

/** 007 FR-616 (IMP-244): a phone that failed this many alerts in a row is not receiving. */
export const NOT_RECEIVING_AFTER = 5;

export type AlertKind = 'reminder' | 'overdue' | 'still' | 'snooze-over';

/** The kind of alert an alert_sent claim key stands for (FR-409 resends the same words). */
export function kindOfKey(key: string): AlertKind {
  if (key.startsWith('z')) return 'snooze-over';
  return key === 's0' ? 'reminder' : key === 's1' ? 'overdue' : 'still';
}

export interface AlertDecision {
  /** Keys to mark as sent; the first one decides whether this sweep sends. */
  keys: string[];
  kind: AlertKind;
  minutesLate: number;
}

/**
 * What to send for one open dose right now, or null (FR-401 – FR-405).
 * Only the latest due stage is sent, so a sweep that was down never sends a backlog.
 */
export function decideAlert(
  at: number,
  now: number,
  snoozeUntil: number | null,
  sent: Set<string>,
): AlertDecision | null {
  if (snoozeUntil !== null && now < snoozeUntil) return null;
  let stage = -1;
  for (let i = 0; i < STAGES.length; i++) if (at + STAGES[i]! * MIN <= now) stage = i;
  if (stage < 0) return null;
  const minutesLate = Math.floor((now - at) / MIN);
  const kind: AlertKind = stage === 0 ? 'reminder' : stage === 1 ? 'overdue' : 'still';
  const stageKey = `s${stage}`;
  if (snoozeUntil !== null) {
    const z = `z${snoozeUntil}`;
    if (!sent.has(z)) return { keys: [z, stageKey], kind: 'snooze-over', minutesLate };
  }
  if (sent.has(stageKey)) return null;
  return { keys: [stageKey], kind, minutesLate };
}

export interface AlertText {
  title: string;
  body: string;
  urgent: boolean;
}

/** Words for Telegram and push. Item names and times only (tech-stack privacy note). */
export function alertText(
  d: { name: string; hhmm: string; doseText: string | null; usualBy: string | null },
  kind: AlertKind,
  minutesLate: number,
  dad: string,
  snoozedBy?: string,
): AlertText {
  const what = `${d.name} ${formatHHMM(d.hhmm)}`;
  switch (kind) {
    case 'reminder':
      return {
        title: `${what} is due`,
        body: [`${dad}: ${what} is due now.`, d.doseText, d.usualBy && `Usually ${d.usualBy}.`]
          .filter(Boolean)
          .join(' '),
        urgent: false,
      };
    case 'overdue':
      return {
        title: `${what} is overdue`,
        body: `${dad}: ${what} is overdue and nobody has marked it. Please check and tap Given or Skip.`,
        urgent: true,
      };
    case 'still':
      // 005 FR-413 (review finding 2): the 2-hour alert says it is the last one.
      if (isLast(minutesLate))
        return {
          title: `Last alert: ${what} still not marked`,
          body: `${dad}: ${what} is 2 hours late and still not marked. This is the last alert. It stays on the chart until someone marks it.`,
          urgent: true,
        };
      return {
        title: `Still not marked: ${what}`,
        body: `${dad}: ${what} is ${minutesLate} min late and still not marked.`,
        urgent: true,
      };
    case 'snooze-over': {
      const body = `${dad}: ${what} is still not marked${snoozedBy ? ` (${snoozedBy} snoozed it)` : ''}.`;
      // FR-413 (IMP-289): no stage is left after 2 hours, so this one is the last too.
      if (isLast(minutesLate))
        return {
          title: `Last alert: ${what} still not marked`,
          body: `${body} This is the last alert. It stays on the chart until someone marks it.`,
          urgent: true,
        };
      return { title: `Snooze over: ${what}`, body, urgent: minutesLate >= 30 };
    }
  }
}

/**
 * FR-412: one alert for several doses that share a time and stage. A single dose gets the usual
 * words. Snooze-over alerts are never combined.
 */
export function groupText(
  ds: { name: string; hhmm: string; doseText: string | null; usualBy: string | null }[],
  kind: Exclude<AlertKind, 'snooze-over'>,
  minutesLate: number,
  dad: string,
): AlertText {
  if (ds.length === 1) return alertText(ds[0]!, kind, minutesLate, dad);
  const time = formatHHMM(ds[0]!.hhmm);
  const names = ds.map((d) => d.name).join(', ');
  const n = `${ds.length} doses at ${time}`;
  switch (kind) {
    case 'reminder':
      return { title: `${n} are due`, body: `${dad}: ${n} are due now: ${names}.`, urgent: false };
    case 'overdue':
      return {
        title: `${n} are overdue`,
        body: `${dad}: ${n} are overdue and nobody has marked them: ${names}. Please check and tap Given or Skip.`,
        urgent: true,
      };
    case 'still':
      if (isLast(minutesLate))
        return {
          title: `Last alert: ${n} still not marked`,
          body: `${dad}: ${n} are 2 hours late and still not marked: ${names}. This is the last alert. They stay on the chart until someone marks them.`,
          urgent: true,
        };
      return {
        title: `Still not marked: ${n}`,
        body: `${dad}: ${n} are ${minutesLate} min late and still not marked: ${names}.`,
        urgent: true,
      };
  }
}
