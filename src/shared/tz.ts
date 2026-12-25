// The one place that converts between Dad's local clock and UTC (D-010, CON-101).
// Built on Intl.DateTimeFormat, which Workers and browsers both ship; no library.

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIN = 60_000;

export function isValidHHMM(v: string): boolean {
  return HHMM_RE.test(v);
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(zone, f);
  }
  return f;
}

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

function wall(ms: number, zone: string): Wall {
  const p: Record<string, number> = {};
  for (const part of formatter(zone).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  return { y: p.year!, mo: p.month!, d: p.day!, h: p.hour! % 24, mi: p.minute!, s: p.second! };
}

/** Milliseconds to add to UTC to get the zone's wall clock at that instant. */
function offset(ms: number, zone: string): number {
  const w = wall(ms, zone);
  const floored = Math.floor(ms / 1000) * 1000;
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - floored;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The zone's local date and time at a UTC instant. */
export function utcToLocal(instant: string | number, zone: string): { date: string; hhmm: string } {
  const w = wall(typeof instant === 'number' ? instant : Date.parse(instant), zone);
  return { date: `${w.y}-${pad(w.mo)}-${pad(w.d)}`, hhmm: `${pad(w.h)}:${pad(w.mi)}` };
}

/** Dad's care date (midnight to midnight in his zone) at a UTC instant. */
export function careDate(instant: string | number, zone: string): string {
  return utcToLocal(instant, zone).date;
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const DAY = 24 * 60 * MIN;

// 002 FR-141 (improvements IMP-026): the zone's offset for a care date, worked out once. null
// means the offset changes near that day (a DST day), where the exact search below is used.
const steady = new Map<string, number | null>();
// Neighbouring days share readings, so each new day costs one offset lookup.
const midnights = new Map<string, number>();
function midnightOffset(ms: number, zone: string): number {
  const key = `${zone}|${ms}`;
  let o = midnights.get(key);
  if (o === undefined) {
    o = offset(ms, zone);
    if (midnights.size >= 5000) midnights.clear();
    midnights.set(key, o);
  }
  return o;
}
function steadyOffset(y: number, mo: number, d: number, zone: string): number | null {
  const key = `${zone}|${y}-${mo}-${d}`;
  const hit = steady.get(key);
  if (hit !== undefined) return hit;
  // Readings a day apart, from the day before to the day after: the same offset at all four
  // means no change near this day, so every time on it uses that offset (a zone changes at most
  // once in a day).
  const midnight = Date.UTC(y, mo - 1, d);
  const o = midnightOffset(midnight - DAY, zone);
  const same = [0, DAY, 2 * DAY].every((k) => midnightOffset(midnight + k, zone) === o);
  if (steady.size >= 5000) steady.clear();
  steady.set(key, same ? o : null);
  return same ? o : null;
}

interface Resolved {
  at: number;
  /** Set when the time falls in a spring-forward gap (minutes long, minutes into it). */
  gap?: { minutes: number; into: number; atMidnight: boolean };
}

function resolve(date: string, hhmm: string, zone: string): Resolved {
  if (!DATE_RE.test(date) || !isValidHHMM(hhmm)) throw new Error('bad local time');
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(':').map(Number) as [number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);

  const fixed = steadyOffset(y, mo, d, zone);
  if (fixed !== null) return { at: asUtc - fixed };
  const key = `${zone}|${date}|${hhmm}`;
  let r = changeDay.get(key);
  if (!r) {
    r = searchChangeDay(asUtc, zone);
    if (changeDay.size >= 5000) changeDay.clear();
    changeDay.set(key, r);
  }
  return r;
}

// Times on the few days near a DST change, each worked out once (FR-141).
const changeDay = new Map<string, Resolved>();

function searchChangeDay(asUtc: number, zone: string): Resolved {
  // Offsets a day either side bracket any transition near this time.
  const before = offset(asUtc - DAY, zone);
  const after = offset(asUtc + DAY, zone);
  const matches = [asUtc - before, asUtc - after]
    .filter((t) => offset(t, zone) === asUtc - t)
    .sort((a, b) => a - b);
  if (matches.length) return { at: matches[0]! };

  // In the gap: find the transition instant between the two readings.
  let lo = Math.min(asUtc - before, asUtc - after);
  let hi = Math.max(asUtc - before, asUtc - after);
  const startOffset = offset(lo, zone);
  while (hi - lo > MIN) {
    const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN;
    if (offset(mid, zone) === startOffset) lo = mid;
    else hi = mid;
  }
  // Just before the jump the clock reads gapStart (a wall time, written as UTC ms).
  const gapStart = hi + startOffset;
  return {
    at: hi,
    gap: {
      minutes: Math.round((offset(hi, zone) - startOffset) / MIN),
      into: Math.round((asUtc - gapStart) / MIN),
      atMidnight: gapStart % DAY === 0,
    },
  };
}

/**
 * The UTC instant (ms) of a local date + HH:MM in a zone (FR-113).
 * A time inside a spring-forward gap becomes the first instant after the gap;
 * a time that happens twice on a fall-back day is the first of the two.
 * Scheduled doses use doseInstant instead.
 */
export function localToUtc(date: string, hhmm: string, zone: string): number {
  return resolve(date, hhmm, zone).at;
}

/**
 * 003 FR-284 (IMP-343): the instant of a clock time that a person says has already happened. As
 * localToUtc, except on the night the clocks go back: of the two instants that read `hhmm`, the
 * later one once it has happened (a minute of slack for the phone's clock), else the first.
 */
export function localToUtcPast(date: string, hhmm: string, zone: string, now: number): number {
  const first = localToUtc(date, hhmm, zone);
  // Clocks go back by 30 minutes (Lord Howe), an hour, or two (Troll).
  for (const back of [120, 60, 30]) {
    const again = first + back * MIN;
    if (again > now + MIN) continue;
    const w = utcToLocal(again, zone);
    if (w.date === date && w.hhmm === hhmm) return again;
  }
  return first;
}

/**
 * The instant of a scheduled dose (002 FR-140). As localToUtc, except that times inside a
 * spring-forward gap stay distinct and in clock order. With T the first instant after the gap,
 * G its length in minutes and m the minutes into it, a gap time is at T - (G - m) x 0.5 s: inside
 * the last 30 s before the jump. Real times are whole minutes, so none is ever met: 01:59 is
 * T - 60 s and 03:00 is T. A gap that starts at local midnight has no earlier instant on that care
 * date, so there a gap time is at T + (m + 1) x 0.5 s.
 */
export function doseInstant(date: string, hhmm: string, zone: string): number {
  const r = resolve(date, hhmm, zone);
  if (!r.gap) return r.at;
  const { minutes, into, atMidnight } = r.gap;
  const step = Math.min(500, Math.floor(60_000 / (minutes + 1)));
  return atMidnight ? r.at + (into + 1) * step : r.at - (minutes - into) * step;
}

/** One care date in one zone: its bounds and its dose instants, each worked out once (FR-141). */
export interface DayClock {
  /** First instant of the care date. */
  start: number;
  /** First instant of the next care date. */
  end: number;
  /** doseInstant for a time on this date. */
  dose(hhmm: string): number;
}

const clocks = new Map<string, DayClock>();
export function dayClock(date: string, zone: string): DayClock {
  const key = `${zone}|${date}`;
  const hit = clocks.get(key);
  if (hit) return hit;
  const instants = new Map<string, number>();
  const clock: DayClock = {
    start: localToUtc(date, '00:00', zone),
    end: localToUtc(addDays(date, 1), '00:00', zone),
    dose(hhmm) {
      let at = instants.get(hhmm);
      if (at === undefined) {
        at = doseInstant(date, hhmm, zone);
        instants.set(hhmm, at);
      }
      return at;
    },
  };
  if (clocks.size >= 2000) clocks.clear();
  clocks.set(key, clock);
  return clock;
}

/**
 * Where a time on Dad's clock falls on the viewer's clock that day (FR-112).
 * dayShift is -1 / +1 when it lands on the viewer's previous / next day.
 */
export function viewerTime(
  date: string,
  hhmm: string,
  dadZone: string,
  viewerZone: string,
): { hhmm: string; dayShift: -1 | 0 | 1 } {
  const local = utcToLocal(localToUtc(date, hhmm, dadZone), viewerZone);
  const shift = local.date === date ? 0 : local.date < date ? -1 : 1;
  return { hhmm: local.hhmm, dayShift: shift };
}

/** True when the two zones show different clock times right now. */
export function zonesDiffer(a: string, b: string, at: number): boolean {
  return offset(at, a) !== offset(at, b);
}

/** "8:00 AM" for a stored "08:00" (display only; no zone involved). */
export function formatHHMM(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(Date.UTC(2000, 0, 1, h, m));
}

/** The phone's own time zone. */
export function phoneZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * A zone as people say it ("Pacific Time"), not its IANA id ("America/Los_Angeles"). Falls back
 * to the city part of the id where the runtime has no generic name. Daily review 2026-12-10.
 */
export function zoneName(zone: string): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longGeneric' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value;
    if (part && !/^GMT/.test(part)) return part;
  } catch {
    // An unknown zone falls through to the id.
  }
  const city = zone.split('/').at(-1);
  return city ? `${city.replace(/_/g, ' ')} time` : zone;
}
