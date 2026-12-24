// The only place the Worker reads the current time (tech-stack §8: time is injected).
let override: (() => Date) | null = null;

export function now(): Date {
  return override ? override() : new Date(Date.now());
}

export function nowIso(): string {
  return now().toISOString();
}

/** Browser tests only (routes/e2eClock.ts): time runs on from `t`, or null for real time. */
export function startClockAt(t: number | null): void {
  const ahead = t === null ? 0 : t - Date.now();
  setClock(t === null ? null : () => new Date(Date.now() + ahead));
}

/** Tests only: pin the clock, or pass null to restore real time. */
export function setClock(fn: (() => Date) | null): void {
  override = fn;
}
