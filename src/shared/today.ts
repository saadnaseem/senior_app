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

/** FR-207: one sentence that says whether Dad is OK. */
export function band(doses: Dose[]): Band {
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
  const next = doses.find((d) => d.state === 'later');
  const detail = next ? `Next: ${next.name} at ${formatHHMM(next.hhmm)}` : null;
  if (!doses.length) return { tone: 'neutral', headline: 'Nothing scheduled today', detail: null };
  const given = doses.filter((d) => d.state === 'given').length;
  const skipped = doses.filter((d) => d.state === 'skipped').length;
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
