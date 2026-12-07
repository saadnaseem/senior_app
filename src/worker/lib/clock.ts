// The only place the Worker reads the current time (tech-stack §8: time is injected).
let override: (() => Date) | null = null;

export function now(): Date {
  return override ? override() : new Date(Date.now());
}

export function nowIso(): string {
  return now().toISOString();
}

/** Tests only: pin the clock, or pass null to restore real time. */
export function setClock(fn: (() => Date) | null): void {
  override = fn;
}
