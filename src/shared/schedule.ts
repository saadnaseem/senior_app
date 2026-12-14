import { limitsText, type AsNeededLimits } from './asNeeded';
// Pure schedule rules shared by the Worker, the web app and (later) feature 003's Today screen.
import { careDate, dayClock, formatHHMM, localToUtc } from './tz';
import { cleanText } from './names';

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
  /** 013 FR-1301 (D-031): an as-needed medicine's limits (a medicine with no times); else null. */
  asNeeded?: AsNeededLimits | null;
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
  /**
   * 002 FR-139 (D-029): this dose was already given or skipped, and a "Start now" edit later the
   * same day moved its time here. The moved-to time is not a second dose today; this one counts.
   */
  movedTo?: { hhmm: string; version: ItemVersion } | null;
}

/**
 * FR-139 (D-029): which new times of an edit take over a marked old time. Old times the edit
 * took away that are covered (marked, or covered by an earlier move) are paired in time order
 * with new times it added that are still open; each pair is one dose, not two.
 */
export function pairMoves(
  removedCovered: string[],
  addedOpen: string[],
): { from: string; to: string }[] {
  const from = [...removedCovered].sort();
  const to = [...addedOpen].sort();
  return from.slice(0, to.length).map((f, i) => ({ from: f, to: to[i]! }));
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
  return scheduledOn(versions, date, zone, recorded, true);
}

/**
 * FR-109, FR-117 and FR-141: the doses as the versions schedule them; `moves` applies FR-139
 * (dosesOn always does; FR-141's equivalence check compares the doses without it).
 */
export function scheduledOn(
  versions: ItemVersion[],
  date: string,
  zone: string,
  recorded: (at: number) => boolean = () => false,
  moves = false,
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
  const out = moves ? withMoves(doses, versions, dayStart, dayEnd, inForceAt, recorded) : doses;
  return out.sort((a, b) => a.at - b.at);
}

/**
 * FR-139 (D-029): an edit that started during this day and moved a time whose dose was already
 * given or skipped does not add the moved-to time as a second dose: that time leaves the day's
 * list (so it never alerts), and the marked dose says where its time moved. Moves chain: a time
 * moved twice still counts once.
 */
function withMoves(
  doses: Dose[],
  versions: ItemVersion[],
  dayStart: number,
  dayEnd: number,
  inForceAt: (at: number) => ItemVersion | null,
  recorded: (at: number) => boolean,
): Dose[] {
  const edits = versions
    .filter((v) => v.change === 'edit')
    .filter((v) => effectiveMs(v) > dayStart && effectiveMs(v) < dayEnd)
    .sort((a, b) => effectiveMs(a) - effectiveMs(b) || a.version - b.version);
  if (!edits.length) return doses;
  const byTime = new Map(doses.map((d) => [d.hhmm, d]));
  // hhmm -> the marked dose that covers it (itself when marked; the original after a move).
  const cover = new Map<string, Dose>();
  for (const d of doses) if (recorded(d.at)) cover.set(d.hhmm, d);
  const hidden = new Set<string>();
  for (const v of edits) {
    const prev = inForceAt(effectiveMs(v) - 1);
    if (!prev || prev.version === v.version) continue;
    const removed = prev.times.filter((t) => !v.times.includes(t) && cover.has(t));
    // A new time with no dose on the list (it had passed when the edit started, or a later
    // edit replaced it) still takes the move, so a later move carries it on.
    const added = v.times.filter((t) => {
      if (prev.times.includes(t)) return false;
      const d = byTime.get(t);
      return d === undefined || (d.version.version === v.version && !recorded(d.at));
    });
    for (const { from, to } of pairMoves(removed, added)) {
      const original = cover.get(from)!;
      cover.delete(from);
      cover.set(to, original);
      hidden.add(to);
      original.movedTo = { hhmm: to, version: v };
    }
  }
  return hidden.size ? doses.filter((d) => !hidden.has(d.hhmm)) : doses;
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
 * 002 FR-134 (improvements IMP-074; FR-139 review 2026-12-10): what stopping an item does to
 * today, worked out from today's own doses of the item (as Today shows them), never from the
 * schedule's current times: after a time was moved, those can name a time that is not a dose
 * today. Only doses still ahead AND not yet marked leave today's list (`dropped`); a dose
 * already given or skipped stays on it (`kept`, FR-117); a passed dose nobody marked stays open
 * (`open`). `done` means the item had doses today and every one is marked.
 */
export function stopToday(
  doses: { hhmm: string; at: string | number; status: string | null }[],
  now: number,
): {
  dropped: string[];
  kept: { hhmm: string; status: string }[];
  open: string[];
  done: boolean;
} {
  const sorted = [...doses].sort((a, b) => a.hhmm.localeCompare(b.hhmm));
  const at = (d: { at: string | number }) => (typeof d.at === 'number' ? d.at : Date.parse(d.at));
  const dropped = sorted.filter((d) => !d.status && at(d) > now).map((d) => d.hhmm);
  const open = sorted.filter((d) => !d.status && at(d) <= now).map((d) => d.hhmm);
  const kept = sorted.filter((d) => d.status).map((d) => ({ hhmm: d.hhmm, status: d.status! }));
  return { dropped, kept, open, done: sorted.length > 0 && !dropped.length && !open.length };
}

const listTimes = (times: string[]) =>
  times.map(formatHHMM).join(times.length === 2 ? ' and ' : ', ');

/** 002 FR-143: today's effect of stopping, in one message. */
export function stopTodayText(
  today: {
    dropped: string[];
    open: string[];
    kept: { hhmm: string; status: string | null }[];
    done: boolean;
  },
  name: string,
): string {
  const one = (n: number, a: string, b: string) => (n === 1 ? a : b);
  const out: string[] = [];
  if (today.dropped.length > 0)
    out.push(
      `The ${listTimes(today.dropped)} ${one(today.dropped.length, 'dose', 'doses')} still to come today will not be on today's list.`,
    );
  if (today.open.length > 0)
    out.push(
      `The ${listTimes(today.open)} ${one(today.open.length, 'dose has', 'doses have')} not been marked. ${one(today.open.length, 'It stays', 'They stay')} on today's list until someone marks ${one(today.open.length, 'it', 'them')}.`,
    );
  for (const k of today.kept)
    out.push(
      `The ${formatHHMM(k.hhmm)} dose was already ${k.status === 'skipped' ? 'skipped' : 'given'} and stays on today's list.`,
    );
  if (today.done && out.length === 0)
    out.push(`Today's ${name} doses are done. It won't appear from tomorrow.`);
  if (out.length === 0) out.push(`No ${name} dose is left today.`);
  return out.join(' ');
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
  field: 'name' | 'doseText' | 'usualBy' | 'times' | 'unit' | 'range' | 'asNeeded';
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
  // 013 FR-1307: limits as words.
  if (prev?.asNeeded || next.asNeeded) {
    const b = prev?.asNeeded ? limitsText(prev.asNeeded) : null;
    const a = next.asNeeded ? limitsText(next.asNeeded) : null;
    if (prev && b !== a) out.push({ field: 'asNeeded', before: b, after: a });
  }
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

/**
 * FR-139 (D-029): for the "When should this change start?" question. `covered` are the times in
 * force today whose dose is already marked (a marked dose that was moved counts for its new
 * time). Returns the times "Start now" would move a marked dose to (no second dose), and the
 * times still ahead that it would really add as open doses.
 */
export function movesToday(
  todayTimes: string[],
  newTimes: string[],
  covered: string[],
  now: number,
  zone: string,
): { moved: { from: string; to: string }[]; added: string[] } {
  const today = careDate(now, zone);
  const next = normaliseTimes(newTimes.filter(Boolean));
  const removed = todayTimes.filter((t) => !next.includes(t) && covered.includes(t));
  const addedAhead = next.filter(
    (t) => !todayTimes.includes(t) && localToUtc(today, t, zone) > now,
  );
  const moved = pairMoves(removed, addedAhead);
  const to = new Set(moved.map((m) => m.to));
  return { moved, added: addedAhead.filter((t) => !to.has(t)) };
}

/** Times as stored: distinct, sorted HH:MM. */
export function normaliseTimes(times: string[]): string[] {
  return [...new Set(times)].sort();
}

/** Trimmed optional text; blank becomes null. */
export function optionalText(v: string | null | undefined): string | null {
  const t = cleanText(v ?? ''); // 001 FR-067
  return t === '' ? null : t;
}
