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

/**
 * The UTC instant (ms) of a local date + HH:MM in a zone (FR-113).
 * A time inside a spring-forward gap becomes the first instant after the gap;
 * a time that happens twice on a fall-back day is the first of the two.
 */
export function localToUtc(date: string, hhmm: string, zone: string): number {
  if (!DATE_RE.test(date) || !isValidHHMM(hhmm)) throw new Error('bad local time');
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(':').map(Number) as [number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);

  // Offsets a day either side bracket any transition near this time.
  const before = offset(asUtc - 24 * 60 * MIN, zone);
  const after = offset(asUtc + 24 * 60 * MIN, zone);
  const matches = [asUtc - before, asUtc - after]
    .filter((t) => offset(t, zone) === asUtc - t)
    .sort((a, b) => a - b);
  if (matches.length) return matches[0]!;

  // In the gap: find the transition instant between the two readings.
  let lo = Math.min(asUtc - before, asUtc - after);
  let hi = Math.max(asUtc - before, asUtc - after);
  const startOffset = offset(lo, zone);
  while (hi - lo > MIN) {
    const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN;
    if (offset(mid, zone) === startOffset) lo = mid;
    else hi = mid;
  }
  return hi;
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
