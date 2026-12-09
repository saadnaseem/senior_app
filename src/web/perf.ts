import { useEffect } from 'react';

/**
 * 003 NFR-213 (IMP-100): how long the app takes to start, and to show a screen's content after
 * a move to it, on the browser's performance timeline (`care:*` marks and measures). A signed-in
 * phone sends the numbers, and nothing else, when it goes to the background.
 */
export type Timed = 'today' | 'history' | 'schedule' | 'family' | 'day';

export function timedScreen(path: string): Timed | null {
  if (path === '/' || path === '/index.html') return 'today';
  if (path === '/history') return 'history';
  if (/^\/history\/\d{4}-\d{2}-\d{2}$/.test(path)) return 'day';
  if (path === '/schedule') return 'schedule';
  if (path === '/family') return 'family';
  return null;
}

const perf = typeof performance !== 'undefined' ? performance : null;
let booted = false;
let pending: { screen: Timed; mark: string } | null = null;
let seq = 0;
const queue: { name: string; ms: number }[] = [];

/** A move to `path` started (app start or a screen move). */
export function markMove(path: string): void {
  const screen = timedScreen(path);
  if (!perf || !screen) {
    pending = null;
    return;
  }
  const mark = `care:${screen}:start:${++seq}`;
  perf.mark(mark);
  pending = { screen, mark };
}

/** `screen` now shows its content (cached or fresh). Measured once per move. */
export function markShown(screen: Timed): void {
  if (!perf) return;
  if (!booted) {
    booted = true;
    const m = perf.measure('care:boot', { start: 0, end: perf.now() });
    queue.push({ name: 'care:boot', ms: Math.round(m.duration) });
  }
  if (!pending || pending.screen !== screen) return;
  const name = `care:to:${screen}`;
  const m = perf.measure(name, pending.mark);
  perf.mark(`care:${screen}:shown`);
  queue.push({ name, ms: Math.round(m.duration) });
  pending = null;
}

/** Calls markShown once `ready` turns true on this screen. */
export function useShown(screen: Timed, ready: boolean): void {
  useEffect(() => {
    if (ready) markShown(screen);
  }, [screen, ready]);
}

/** NFR-213: send what was measured; called when the page goes to the background. */
export function flushTimings(): void {
  if (!queue.length || typeof fetch === 'undefined') return;
  const timings = queue.splice(0, 20);
  // keepalive lets it finish after the page is hidden. JSON, like every write (CSRF guard).
  void fetch('/api/timings', {
    method: 'POST',
    credentials: 'same-origin',
    keepalive: true,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ timings }),
  }).catch(() => {});
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushTimings();
  });
}

/** For tests. */
export const _queued = () => [...queue];
