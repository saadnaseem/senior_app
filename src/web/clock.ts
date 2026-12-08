// 010 FR-915: screens work from Dad's clock on the server, not the phone's clock.
// Every /api/me and /api/today answer carries the server's `now`; we keep the difference.
let offset = 0;

export function syncClock(serverIso: string): void {
  const t = Date.parse(serverIso);
  if (Number.isFinite(t)) offset = t - Date.now();
}

export function serverNow(): number {
  return Date.now() + offset;
}
