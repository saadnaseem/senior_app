// Pure schedule rules shared by the Worker, the web app and (later) feature 003's Today screen.
import { careDate, dayClock, localToUtc } from './tz';

export const ITEM_KINDS = ['insulin', 'medicine', 'bp', 'custom'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export const ITEM_NAME_MAX = 40;
export const DOSE_TEXT_MAX = 60;
export const USUAL_BY_MAX = 30;
export const UNIT_MAX = 20; // 012 FR-1101
export const MAX_TIMES = 6;
export const MAX_ITEMS = 30;

export const KIND_LABEL: Record<ItemKind, string> = {
  insulin: 'Insulin',
  medicine: 'Medicine',
  bp: 'BP check',
  custom: 'Other',
};

/** FR-104: names filled in for the user; medicine has none. */
export const DEFAULT_NAME: Record<ItemKind, string> = {
  insulin: 'Insulin',
  medicine: '',
  bp: 'BP check',
  custom: '',
};

export interface VersionState {
  name: string;
  doseText: string | null;
  usualBy: string | null;
  times: string[];
  /** 012: custom items only; null means entries are just "Done". */
  unit: string | null;
  /** 012 FR-1112: lowest and highest number accepted (custom items with a unit only). */
  range?: ValueRange;
}

/** [lowest, highest]; either may be null. null = no limits of its own. */
export type ValueRange = [number | null, number | null] | null;

export const rangeText = (r: ValueRange, unit?: string | null): string | null => {
  if (!r || (r[0] === null && r[1] === null)) return null;
  const u = unit ? ` ${unit}` : '';
  if (r[0] !== null && r[1] !== null) return `${r[0]} to ${r[1]}${u}`;
  return r[0] !== null ? `${r[0]}${u} or more` : `up to ${r[1]}${u}`;
};

/** Stored form: JSON, or null when there are no limits. */
export const rangeJson = (r: ValueRange | undefined) =>
  r && (r[0] !== null || r[1] !== null) ? JSON.stringify(r) : null;
export const parseRange = (s: string | null | undefined): ValueRange =>
  s ? (JSON.parse(s) as ValueRange) : null;

export interface ItemVersion extends VersionState {
  version: number;
  effectiveFrom: string;
  change: 'add' | 'edit' | 'stop';
}

/** The version in force at an instant, or null if the item did not exist or was stopped (FR-109). */
export function versionAt(versions: ItemVersion[], instant: number): ItemVersion | null {
  let best: ItemVersion | null = null;
  for (const v of versions) {
    if (Date.parse(v.effectiveFrom) > instant) continue;
    if (!best || v.version > best.version) best = v;
  }
  return best && best.change !== 'stop' ? best : null;
}

const parsedFrom = new WeakMap<ItemVersion, number>();
/** A version's effective-from as ms, parsed once per loaded version (FR-141). */
function effectiveMs(v: ItemVersion): number {
  let ms = parsedFrom.get(v);
  if (ms === undefined) {
    ms = Date.parse(v.effectiveFrom);
    parsedFrom.set(v, ms);
  }
  return ms;
}

export interface Dose {
  hhmm: string;
  at: number;
  version: ItemVersion;
}

/**
 * The doses of one item on a care date: each time counts only if its version is in force then
 * (FR-109). `recorded(at)` says whether a live record exists for the dose at that instant: such a
 * dose stays on the list under the version that scheduled it, even if a later edit or stop took
 * its time away (FR-117), so a dose marked early is never orphaned.
 */
export function dosesOn(
  versions: ItemVersion[],
  date: string,
  zone: string,
  recorded: (at: number) => boolean = () => false,
): Dose[] {
  const doses: Dose[] = [];
  const seen = new Set<string>();
  // FR-141: each effective-from parsed once; each time's instant worked out once a day.
  const day = dayClock(date, zone);
  const instant = (hhmm: string) => day.dose(hhmm); // FR-140
  const inForceAt = (at: number) => {
    let best: ItemVersion | null = null;
    for (const v of versions) {
      if (effectiveMs(v) > at) continue;
      if (!best || v.version > best.version) best = v;
    }
    return best && best.change !== 'stop' ? best : null;
  };
  // Every dose of the day lies in [dayStart, dayEnd). A version can be in force then only if it
  // starts before dayEnd and no later version had already started when it, or the day, began.
  const dayStart = day.start;
  const dayEnd = day.end;
  const couldBeInForce = (v: ItemVersion) => {
    const start = Math.max(effectiveMs(v), dayStart);
    if (start >= dayEnd) return false;
    return !versions.some((w) => w.version > v.version && effectiveMs(w) <= start);
  };
  for (const v of versions) {
    if (!v.times.length || !couldBeInForce(v)) continue;
    for (const hhmm of v.times) {
      if (seen.has(hhmm)) continue;
      const at = instant(hhmm);
      const inForce = inForceAt(at);
      if (inForce && inForce.version === v.version) {
        doses.push({ hhmm, at, version: v });
        seen.add(hhmm);
      }
    }
  }
  // FR-117: newest version first, so the kept dose shows the latest name it was scheduled under.
  for (const v of [...versions].sort((a, b) => b.version - a.version)) {
    if (v.change === 'stop' || effectiveMs(v) >= dayEnd) continue;
    for (const hhmm of v.times) {
      if (seen.has(hhmm)) continue;
      const at = instant(hhmm);
      // Only a time this version could have scheduled: on or after it took effect.
      if (at < effectiveMs(v) || !recorded(at)) continue;
      doses.push({ hhmm, at, version: v });
      seen.add(hhmm);
    }
  }
  return doses.sort((a, b) => a.at - b.at);
}

/**
 * FR-110: times still ahead today under the old schedule that will not be on
 * today's list after the change, when the change leaves fewer doses to come today.
 */
export function dropsToday(
  oldTimes: string[],
  newTimes: string[],
  now: number,
  zone: string,
): string[] {
  const today = careDate(now, zone);
  const ahead = (times: string[]) => times.filter((t) => localToUtc(today, t, zone) > now).sort();
  const before = ahead(oldTimes);
  const after = ahead(newTimes);
  if (after.length >= before.length) return [];
  return before.filter((t) => !after.includes(t));
}

/**
 * 002 FR-134 (improvements IMP-074): what stopping an item does to today. Only doses still ahead
 * AND not yet marked leave today's list (`dropped`); a dose already given or skipped stays on it
 * (`kept`, FR-117), so it is never called "still to come"; a passed dose nobody marked stays open
 * (`open`). `done` means the item had doses today and every one is marked.
 */
export function stopToday(
  todayTimes: string[],
  marked: { hhmm: string; status: string }[],
  now: number,
  zone: string,
): {
  dropped: string[];
  kept: { hhmm: string; status: string }[];
  open: string[];
  done: boolean;
} {
  const status = new Map(marked.map((m) => [m.hhmm, m.status]));
  const times = normaliseTimes(todayTimes);
  const ahead = new Set(dropsToday(times, [], now, zone));
  const dropped = times.filter((t) => ahead.has(t) && !status.has(t));
  const open = times.filter((t) => !ahead.has(t) && !status.has(t));
  const kept = [...status]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([hhmm, s]) => ({ hhmm, status: s }));
  return { dropped, kept, open, done: times.length > 0 && !dropped.length && !open.length };
}

/**
 * FR-130 (IMP-015): for a new item, which of its times have already passed today (they first
 * count tomorrow, FR-109) and which are still ahead today. Blank times are ignored.
 */
export function passedToday(
  times: string[],
  now: number,
  zone: string,
): { passed: string[]; ahead: string[] } {
  const today = careDate(now, zone);
  const set = normaliseTimes(times.filter(Boolean));
  const passed = set.filter((t) => localToUtc(today, t, zone) < now);
  return { passed, ahead: set.filter((t) => !passed.includes(t)) };
}

const KIND_ORDER: Record<ItemKind, number> = { insulin: 0, medicine: 1, bp: 2, custom: 3 };

/** FR-101: by time of day, then insulin / medicine / BP, then name. */
export function compareRows(
  a: { hhmm: string; kind: ItemKind; name: string },
  b: { hhmm: string; kind: ItemKind; name: string },
): number {
  if (a.hhmm !== b.hhmm) return a.hhmm < b.hhmm ? -1 : 1;
  if (a.kind !== b.kind) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  return a.name.localeCompare(b.name, 'en');
}

export interface FieldChange {
  field: 'name' | 'doseText' | 'usualBy' | 'times' | 'unit' | 'range';
  before: string | string[] | null;
  after: string | string[] | null;
}

/** FR-107: what changed between two versions (prev null for an add). */
export function diffVersions(prev: VersionState | null, next: VersionState): FieldChange[] {
  const out: FieldChange[] = [];
  const fields = ['name', 'doseText', 'usualBy', 'times', 'unit'] as const;
  for (const field of fields) {
    const before = prev ? prev[field] : null;
    const after = next[field];
    if (JSON.stringify(before) !== JSON.stringify(after)) out.push({ field, before, after });
  }
  // FR-1112: limits are shown as words ("20 to 600").
  const before = prev ? rangeText(prev.range ?? null) : null;
  const after = rangeText(next.range ?? null);
  if (prev && before !== after) out.push({ field: 'range', before, after });
  else if (!prev && after) out.push({ field: 'range', before: null, after });
  return out;
}

/**
 * FR-110: the doses still ahead today before and after an edit, or null when the edit
 * leaves today's remaining doses as they were.
 */
export function todayChange(
  oldTimes: string[],
  newTimes: string[],
  now: number,
  zone: string,
): { before: string[]; after: string[] } | null {
  const today = careDate(now, zone);
  const ahead = (times: string[]) => times.filter((t) => localToUtc(today, t, zone) > now).sort();
  const before = ahead(oldTimes);
  const after = ahead(newTimes);
  return JSON.stringify(before) === JSON.stringify(after) ? null : { before, after };
}

/** Times as stored: distinct, sorted HH:MM. */
export function normaliseTimes(times: string[]): string[] {
  return [...new Set(times)].sort();
}

/** Trimmed optional text; blank becomes null. */
export function optionalText(v: string | null | undefined): string | null {
  const t = (v ?? '').normalize('NFC').trim().replace(/\s+/gu, ' ');
  return t === '' ? null : t;
}
