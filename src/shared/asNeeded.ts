// 013 FR-1301 to FR-1308 (D-031): as-needed medicines.
import { addDays, careDate, formatHHMM, localToUtc, utcToLocal } from './tz';

/** null fields = no limit. */
export interface AsNeededLimits {
  gapHours: number | null;
  maxPerDay: number | null;
}

export const GAP_HOURS = { min: 1, max: 24 };
export const MAX_PER_DAY = { min: 1, max: 12 };
/** FR-1305: with no gap set, a dose within this long of another still asks first. */
export const NO_GAP_ASK_MS = 60 * 60_000;
/** FR-1303: how far back "Last given" looks. */
export const RECENT_MS = 24 * 60 * 60_000;

/**
 * The doses a check at `at` must know of: 24 hours either side, for the gap, and the whole care
 * day, for the daily limit. Only a 25-hour day (IMP-294) reaches past the 24 hours.
 */
export function nearTimes(at: number, zone: string): { from: number; to: number } {
  const day = careDate(at, zone);
  return {
    from: Math.min(at - RECENT_MS, localToUtc(day, '00:00', zone)),
    to: Math.max(at + RECENT_MS, localToUtc(addDays(day, 1), '00:00', zone) - 1),
  };
}

/** Stored form: two columns, read back as limits only for a medicine with no times. */
export const limitsFrom = (
  kind: string,
  times: readonly string[],
  gap: number | null,
  max: number | null,
): AsNeededLimits | null => (isAsNeeded(kind, times) ? { gapHours: gap, maxPerDay: max } : null);

/** An as-needed medicine is a Medicine with no set times (013 §5). */
export const isAsNeeded = (kind: string, times: readonly string[]) =>
  kind === 'medicine' && times.length === 0;

/** "At least 4 hours apart · at most 4 a day", or "No limits". */
export function limitsText(l: AsNeededLimits | null | undefined): string {
  if (!l) return 'No limits';
  const parts: string[] = [];
  if (l.gapHours !== null)
    parts.push(`at least ${l.gapHours} ${l.gapHours === 1 ? 'hour' : 'hours'} apart`);
  if (l.maxPerDay !== null) parts.push(`at most ${l.maxPerDay} a day`);
  if (!parts.length) return 'No limits';
  const s = parts.join(' · ');
  return s[0]!.toUpperCase() + s.slice(1);
}

export interface Given {
  takenAt: string;
  by: string;
}

export type AsNeededCheck =
  /** `at`: when the dose being checked was (or is) given; `last`: the dose nearest to it. */
  | { kind: 'gap' | 'soon'; at: number; last: Given; nextAt: string | null }
  | { kind: 'max'; last: Given; count: number; max: number };

/**
 * FR-1305 / FR-1306: whether a dose at `at` asks first. `given` holds the live doses near it (at
 * least the last 24 hours); `sameDay` counts those on its care day. IMP-288: the daily limit comes
 * first, since a next time is no use once it is reached.
 */
export function asNeededCheck(
  limits: AsNeededLimits,
  given: Given[],
  at: number,
  sameDay: (g: Given) => boolean,
): AsNeededCheck | null {
  if (!given.length) return null;
  const today = given.filter(sameDay);
  if (limits.maxPerDay !== null && today.length >= limits.maxPerDay) {
    const last = [...today].sort((a, b) => Date.parse(b.takenAt) - Date.parse(a.takenAt))[0]!;
    return { kind: 'max', last, count: today.length, max: limits.maxPerDay };
  }
  const gapMs = limits.gapHours !== null ? limits.gapHours * 3_600_000 : NO_GAP_ASK_MS;
  const away = (g: Given) => Math.abs(Date.parse(g.takenAt) - at);
  const near = given.filter((g) => away(g) < gapMs).sort((a, b) => away(a) - away(b));
  if (near.length) {
    const last = near[0]!;
    const nextAt =
      limits.gapHours !== null ? new Date(Date.parse(last.takenAt) + gapMs).toISOString() : null;
    return { kind: limits.gapHours !== null ? 'gap' : 'soon', at, last, nextAt };
  }
  return null;
}

/** "2:10 PM", "yesterday 11:30 PM", "tomorrow 1:00 AM". */
export function whenText(iso: string, now: number, zone: string): string {
  const t = utcToLocal(iso, zone);
  const time = formatHHMM(t.hhmm);
  const today = utcToLocal(now, zone).date;
  return t.date === today ? time : t.date < today ? `yesterday ${time}` : `tomorrow ${time}`;
}

/** "at 2:10 PM", "yesterday at 11:30 PM". */
export function atText(iso: string, now: number, zone: string): string {
  const w = whenText(iso, now, zone);
  const i = w.indexOf(' ');
  return /^\d/.test(w) ? `at ${w}` : `${w.slice(0, i)} at ${w.slice(i + 1)}`;
}

/** FR-1305: the words for a check, e.g. "Ayesha gave it at 2:10 PM. At least 4 hours apart: next from 6:10 PM." */
export function checkText(c: AsNeededCheck, now: number, zone: string): string {
  const last = `${c.last.by} gave it ${atText(c.last.takenAt, now, zone)}.`;
  if (c.kind === 'max')
    return `${last} It has been given ${c.count === 1 ? 'once' : `${c.count} times`} today; the limit is ${c.max} a day.`;
  if (c.kind === 'soon') return `${last} Check it has not already been given.`;
  // IMP-288: a picked earlier time has no "next"; it is only too close to that dose.
  if (c.at < now - 60_000)
    return `${last} That is too close to the ${whenText(c.last.takenAt, now, zone)} dose: at least ${hoursText(c)} apart.`;
  return `${last} At least ${hoursText(c)} apart: next from ${whenText(c.nextAt!, now, zone)}.`;
}

function hoursText(c: { last: Given; nextAt: string | null }): string {
  const h = Math.round((Date.parse(c.nextAt!) - Date.parse(c.last.takenAt)) / 3_600_000);
  return `${h} ${h === 1 ? 'hour' : 'hours'}`;
}
