import { now } from './clock';

// FR-010: 5 consecutive wrong PINs from one phone lock it for 15 minutes.
// Backstop (plan §8): 20 wrong PINs from one network address in 15 minutes.
export const DEVICE_LIMIT = 5;
export const IP_LIMIT = 20;
export const WINDOW_MS = 15 * 60_000;

interface AttemptRow {
  key: string;
  failures: number;
  window_start: string;
  locked_until: string | null;
}

async function load(db: D1Database, key: string) {
  return db.prepare('SELECT * FROM pin_attempt WHERE key = ?').bind(key).first<AttemptRow>();
}

/** Returns the time the lock ends, or null when attempts are allowed. */
export async function lockedUntil(db: D1Database, keys: string[]): Promise<Date | null> {
  const t = now().getTime();
  let until: number | null = null;
  for (const key of keys) {
    const row = await load(db, key);
    const end = row?.locked_until ? Date.parse(row.locked_until) : 0;
    if (end > t) until = Math.max(until ?? 0, end);
  }
  return until ? new Date(until) : null;
}

/** Record a wrong PIN. Returns tries left for the device and the lock end if now locked. */
export async function recordFailure(
  db: D1Database,
  deviceKey: string,
  ipKey: string,
): Promise<{ triesLeft: number; lockedUntil: Date | null }> {
  const t = now().getTime();
  let triesLeft = DEVICE_LIMIT;
  let lockEnd: number | null = null;
  for (const [key, limit] of [
    [deviceKey, DEVICE_LIMIT],
    [ipKey, IP_LIMIT],
  ] as const) {
    const row = await load(db, key);
    const fresh = !row || t - Date.parse(row.window_start) > WINDOW_MS;
    const failures = fresh ? 1 : row.failures + 1;
    const windowStart = fresh ? new Date(t).toISOString() : row.window_start;
    const locked = failures >= limit ? new Date(t + WINDOW_MS).toISOString() : null;
    await db
      .prepare(
        `INSERT INTO pin_attempt (key, failures, window_start, locked_until) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET failures = excluded.failures,
           window_start = excluded.window_start, locked_until = excluded.locked_until`,
      )
      .bind(key, locked ? 0 : failures, locked ? new Date(t).toISOString() : windowStart, locked)
      .run();
    if (key === deviceKey) triesLeft = Math.max(0, limit - failures);
    if (locked) lockEnd = Math.max(lockEnd ?? 0, Date.parse(locked));
  }
  return { triesLeft, lockedUntil: lockEnd ? new Date(lockEnd) : null };
}

/** A correct PIN resets the phone's consecutive-failure count. */
export async function clearDevice(db: D1Database, deviceKey: string): Promise<void> {
  await db.prepare('DELETE FROM pin_attempt WHERE key = ?').bind(deviceKey).run();
}
