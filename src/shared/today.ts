// Pure rules for today's checklist (003). Shared by the Worker, the web app and the cron sweep.
import type { ItemKind } from './schedule';
import { formatHHMM } from './tz';

export const OVERDUE_AFTER_MS = 30 * 60_000; // D-014
export const REASON_MAX = 80;

export type DoseState = 'later' | 'due' | 'overdue' | 'given' | 'skipped';

export interface DoseRecord {
  id: string;
  status: 'given' | 'skipped';
  by: string;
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
}

const KIND_ORDER: Record<ItemKind, number> = { insulin: 0, medicine: 1, bp: 2, custom: 3 };

export function compareDoses(a: Dose, b: Dose): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return a.name.localeCompare(b.name, 'en');
}

const named = (ds: Dose[]) => {
  const parts = ds.map((d) => `${d.name} ${formatHHMM(d.hhmm)}`);
  return parts.length <= 2
    ? parts.join(' and ')
    : `${parts.slice(0, 2).join(', ')} and ${parts.length - 2} more`;
};

/**
 * FR-207: one sentence that says whether the person cared for is OK. FR-230: `yesterday`'s doses
 * (FR-217) count only while still open; "Next" is the earliest dose to come, in any input order.
 */
export function band(today: Dose[], yesterday: Dose[] = []): Band {
  const open = yesterday.filter((d) => d.state === 'due' || d.state === 'overdue');
  const doses = [...open, ...today];
  const overdue = doses.filter((d) => d.state === 'overdue');
  if (overdue.length) {
    return {
      tone: 'overdue',
      headline:
        overdue.length === 1
          ? `${named(overdue)} is overdue`
          : `${overdue.length} overdue: ${named(overdue)}`,
      detail: 'Give it and tap Given, or tap Skip with a reason.',
    };
  }
  const due = doses.filter((d) => d.state === 'due');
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
  if (skipped) {
    return {
      tone: 'neutral',
      headline: `${next ? 'Done so far' : 'Done for today'} · ${skipped} skipped`,
      detail,
    };
  }
  if (!given) return { tone: 'neutral', headline: 'Nothing due yet', detail };
  return {
    tone: 'done',
    headline: next ? 'All done so far today' : 'All done for today',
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
