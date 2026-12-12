import { now } from './clock';

// FR-010: 5 consecutive wrong PINs from one phone lock it for 15 minutes.
// Backstops (plan §8, FR-026): 20 wrong PINs from one network in 15 minutes, and 30 for the
// whole circle, so a client that drops its device cookie and rotates addresses still cannot
// guess the 6-digit PIN at speed.
export const DEVICE_LIMIT = 5;
export const IP_LIMIT = 20;
export const CIRCLE_LIMIT = 30;
export const WINDOW_MS = 15 * 60_000;
/**
 * 001 FR-065 (IMP-132): at most 60 wrong PINs for the whole circle in 24 hours; then joining
 * pauses for 24 hours and admins are told. The 15-minute caps alone allow about 2,880 a day.
 */
export const CIRCLE_DAY_LIMIT = 60;
export const DAY_MS = 24 * 60 * 60_000;

export interface Counter {
  key: string;
  limit: number;
  /** How long its count runs before it starts again, and how long it locks. 15 minutes if unset. */
  windowMs?: number;
  /**
   * A counter shared by many phones. 001 FR-068: it counts a try only when the narrower counters
   * (this phone, this network) are not locked, so one phone cannot use it up for everyone.
   */
  shared?: boolean;
  /** A circle-wide counter: reaching it stops everyone joining, so admins are told. */
  circle?: boolean;
}

const windowOf = (c: Counter) => c.windowMs ?? WINDOW_MS;

/** The counters one PIN attempt is checked against: the phone first. */
export function countersFor(deviceKey: string, ip: string, circleId: string): Counter[] {
  return [
    { key: deviceKey, limit: DEVICE_LIMIT },
    { key: `ip:${networkOf(ip)}`, limit: IP_LIMIT },
    ...circleKeys(circleId).map((key, i) =>
      i === 0
        ? { key, limit: CIRCLE_LIMIT, shared: true, circle: true }
        : { key, limit: CIRCLE_DAY_LIMIT, windowMs: DAY_MS, shared: true, circle: true },
    ),
  ];
}

const circleKeys = (circleId: string) => [`circle:${circleId}`, `circle-day:${circleId}`];

/**
 * 001 FR-068: a new invite link or a new PIN shuts out whoever was guessing, so the family-wide
 * counters start again and the family can join with the new link at once.
 */
export async function clearCircleCounters(db: D1Database, circleId: string): Promise<void> {
  const keys = circleKeys(circleId);
  await db
    .prepare(`DELETE FROM pin_attempt WHERE key IN (${keys.map(() => '?').join(', ')})`)
    .bind(...keys)
    .run();
}

/** 001 FR-029, FR-060: setup-code tries, 5 per network and 20 in all per 15 minutes. */
export function setupCounters(ip: string): Counter[] {
  return [
    { key: `setup:ip:${networkOf(ip)}`, limit: 5 },
    { key: 'setup:all', limit: 20, shared: true },
  ];
}

/** IPv6 addresses are counted per /64 (one home or phone network), IPv4 per address. */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  return `${full
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

export type Reservation =
  | { locked: true; until: Date; circleLocked: boolean }
  | { locked: false; counts: Map<string, number> };

/**
 * Count this attempt on every counter BEFORE the PIN is checked, in one atomic statement per
 * counter, so parallel requests cannot all slip past the limit (they each see the running count).
 * A counter whose window has passed starts again from 1. 001 FR-068: the narrower counters go
 * first; the shared ones are counted only if none of those is locked.
 */
export async function reserveAttempt(db: D1Database, counters: Counter[]): Promise<Reservation> {
  const t = now().getTime();
  const counts = new Map<string, number>();
  for (const group of [counters.filter((c) => !c.shared), counters.filter((c) => c.shared)]) {
    if (!group.length) continue;
    const until = await countTry(db, group, t, counts);
    if (until) {
      // Requests that raced past the limit lock the counter now (no-op if it is already locked).
      const changed = await lock(
        db,
        group.filter((c) => (counts.get(c.key) ?? 0) > c.limit),
        t,
      );
      return { locked: true, until: new Date(until), circleLocked: changed.some((c) => c.circle) };
    }
  }
  return { locked: false, counts };
}

/** Adds one try to each counter; returns when the latest lock among them ends, or 0. */
async function countTry(
  db: D1Database,
  counters: Counter[],
  t: number,
  counts: Map<string, number>,
) {
  const nowIso = new Date(t).toISOString();
  const fresh = `window_start < ?3 AND (locked_until IS NULL OR locked_until <= ?2)`;
  const rows = await db.batch<{ key: string; failures: number; locked_until: string | null }>(
    counters.map((counter) =>
      db
        .prepare(
          `INSERT INTO pin_attempt (key, failures, window_start, locked_until) VALUES (?1, 1, ?2, NULL)
           ON CONFLICT(key) DO UPDATE SET
             failures = CASE WHEN ${fresh} THEN 1 ELSE failures + 1 END,
             window_start = CASE WHEN ${fresh} THEN ?2 ELSE window_start END
           RETURNING key, failures, locked_until`,
        )
        .bind(counter.key, nowIso, new Date(t - windowOf(counter)).toISOString()),
    ),
  );
  let until = 0;
  counters.forEach((counter, i) => {
    const row = rows[i]!.results[0]!;
    const end = row.locked_until ? Date.parse(row.locked_until) : 0;
    if (end > t) until = Math.max(until, end);
    else if (row.failures > counter.limit) until = Math.max(until, t + windowOf(counter)); // raced past
    counts.set(counter.key, row.failures);
  });
  return until;
}

/**
 * A wrong PIN: lock every counter that has now reached its limit. Tries left is the lowest of the
 * counters (001 FR-065), not only the phone's; `circleLocked` says this try started a circle-wide
 * lock (001 FR-068: only the request whose UPDATE locked it, so admins are told once).
 */
export async function wrongPin(
  db: D1Database,
  counters: Counter[],
  counts: Map<string, number>,
): Promise<{ triesLeft: number; lockedUntil: Date | null; circleLocked: boolean }> {
  const t = now().getTime();
  const full = counters.filter((c) => (counts.get(c.key) ?? 0) >= c.limit);
  const changed = await lock(db, full, t);
  const triesLeft = Math.min(...counters.map((c) => c.limit - (counts.get(c.key) ?? 0)));
  return {
    triesLeft: Math.max(0, triesLeft),
    lockedUntil: full.length ? new Date(t + Math.max(...full.map(windowOf))) : null,
    circleLocked: changed.some((c) => c.circle),
  };
}

/** A correct PIN resets the phone's consecutive count and gives back the shared counters' try. */
export async function rightPin(db: D1Database, counters: Counter[]): Promise<void> {
  const [device, ...shared] = counters;
  await db.batch([
    db.prepare('DELETE FROM pin_attempt WHERE key = ?').bind(device!.key),
    ...shared.map((c) =>
      db
        .prepare(
          'UPDATE pin_attempt SET failures = MAX(failures - 1, 0) WHERE key = ? AND locked_until IS NULL',
        )
        .bind(c.key),
    ),
  ]);
}

/** Locks each counter not already locked; returns the ones this call locked. */
async function lock(db: D1Database, counters: Counter[], t: number): Promise<Counter[]> {
  if (!counters.length) return [];
  const nowIso = new Date(t).toISOString();
  const res = await db.batch(
    counters.map((c) =>
      db
        .prepare(
          `UPDATE pin_attempt SET failures = 0, window_start = ?2, locked_until = ?3
           WHERE key = ?1 AND (locked_until IS NULL OR locked_until <= ?2)`,
        )
        .bind(c.key, nowIso, new Date(t + windowOf(c)).toISOString()),
    ),
  );
  return counters.filter((_, i) => (res[i]?.meta.changes ?? 0) > 0);
}
