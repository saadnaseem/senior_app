// 003 FR-277: swipe left or right on a main page to move between the bottom tabs. The page follows
// the finger, then slides off while the next tab slides in (DESIGN.md Motion: Tab swipe).
import { useEffect } from 'react';
import { navigate } from './router';

export const SWIPE = {
  lock: 10, // px before the direction is decided
  ratio: 2, // sideways at least twice as far as up or down
  minX: 70, // px, within maxMs
  maxMs: 800,
  share: 0.35, // of the screen width, at any speed
  flick: 0.5, // px per ms, over at least flickX
  flickX: 30,
  edge: 24, // px from the screen's side: the phone's own Back gesture
  resist: 0.25, // how far the page moves past the first or last tab
};
const SLIDE_MS = 260;
const BACK_MS = 200;
const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export const TAB_PATHS = ['/', '/history', '/schedule', '/family'] as const;
const isTabPath = (p: string) => (TAB_PATHS as readonly string[]).includes(p);

/** The tab next to this page in that direction (dx < 0: the next one), or null. */
export function neighbour(path: string, dx: number): string | null {
  const i = (TAB_PATHS as readonly string[]).indexOf(path);
  if (i < 0 || dx === 0) return null;
  return TAB_PATHS[i + (dx < 0 ? 1 : -1)] ?? null;
}

/** After the finger moved (dx, dy): 'x' for a swipe, 'y' for a scroll, null while undecided. */
export function lockDirection(dx: number, dy: number): 'x' | 'y' | null {
  if (Math.hypot(dx, dy) < SWIPE.lock) return null;
  return Math.abs(dx) >= SWIPE.ratio * Math.abs(dy) ? 'x' : 'y';
}

/**
 * On release of a sideways swipe: the tab to open, or null to slide back. `v` is the finger's
 * speed over its last moments, px per ms.
 */
export function swipeTarget(
  path: string,
  dx: number,
  ms: number,
  width: number,
  v = 0,
): string | null {
  const to = neighbour(path, dx);
  if (!to) return null;
  const far = Math.abs(dx) >= SWIPE.share * width;
  const quick = Math.abs(dx) >= SWIPE.minX && ms <= SWIPE.maxMs;
  const flick =
    Math.abs(dx) >= SWIPE.flickX && Math.abs(v) >= SWIPE.flick && Math.sign(v) === Math.sign(dx);
  return far || quick || flick ? to : null;
}

/** Where a swipe may not start: typing, time pickers, things that scroll sideways, open sheets. */
function blocked(target: EventTarget | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  for (let el = target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable="true"], [data-no-swipe]'))
      return true;
    const x = getComputedStyle(el).overflowX;
    if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const page = () => document.querySelector<HTMLElement>('[data-screen] > main');

/** Where the next page starts, in px from its place; taken once by the new Screen. */
let entering: number | null = null;

/**
 * 003 FR-277: the new tab's page slides in after a swipe, right beside the old one as it leaves.
 * Screen calls this when it mounts.
 */
export function slideIn(el: HTMLElement | null): void {
  const from = entering;
  entering = null;
  if (from === null || !el || reduced() || !el.animate) return;
  el.animate([{ transform: `translateX(${from}px)` }, { transform: 'translateX(0)' }], {
    duration: SLIDE_MS,
    easing: EASE_OUT,
  });
}

/**
 * A still copy of the page as it leaves, laid over the screen beside the new page and under the
 * tab bar (z-10), so both pages move together. Removed when its slide ends.
 */
function leaving(el: HTMLElement, dx: number, to: number): void {
  const r = el.getBoundingClientRect();
  const copy = el.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  Object.assign(copy.style, {
    position: 'fixed',
    top: `${r.top}px`,
    left: `${r.left - dx}px`,
    width: `${r.width}px`,
    margin: '0',
    pointerEvents: 'none',
    transform: `translateX(${dx}px)`,
  });
  // Its own background, so nothing shows through it. On the body: the old screen is gone as soon
  // as the tab changes.
  copy.style.backgroundColor = getComputedStyle(el.parentElement ?? el).backgroundColor;
  document.body.appendChild(copy);
  const a = copy.animate(
    [{ transform: `translateX(${dx}px)` }, { transform: `translateX(${to}px)` }],
    { duration: SLIDE_MS, easing: EASE_OUT },
  );
  const end = () => copy.remove();
  a.onfinish = end;
  a.oncancel = end;
  setTimeout(end, SLIDE_MS + 200); // in case the animation never reports back
}

export function useTabSwipe(): void {
  useEffect(() => {
    type Track = {
      x: number;
      y: number;
      t: number;
      dir: 'x' | 'y' | null;
      dx: number;
      recent: { x: number; t: number }[];
    };
    let s: Track | null = null;
    let busy = false; // a slide is running

    const reset = (el: HTMLElement | null) => {
      if (el) el.style.transform = '';
    };

    const onStart = (e: TouchEvent) => {
      s = null;
      if (busy || e.touches.length !== 1) return;
      // Zoomed in, a sideways drag moves around the page, not to another tab.
      if ((window.visualViewport?.scale ?? 1) > 1.01) return;
      if (!isTabPath(location.pathname)) return;
      const p = e.touches[0]!;
      if (p.clientX < SWIPE.edge || p.clientX > window.innerWidth - SWIPE.edge) return;
      if (blocked(e.target)) return;
      s = { x: p.clientX, y: p.clientY, t: e.timeStamp, dir: null, dx: 0, recent: [] };
    };

    const onMove = (e: TouchEvent) => {
      if (!s) return;
      // A second finger (a pinch) is never a swipe.
      if (e.touches.length > 1) {
        if (s.dir === 'x') reset(page());
        s = null;
        return;
      }
      const p = e.touches[0]!;
      const dx = p.clientX - s.x;
      if (!s.dir) s.dir = lockDirection(dx, p.clientY - s.y);
      if (s.dir === 'y') {
        s = null; // a scroll: the browser has it
        return;
      }
      if (s.dir !== 'x') return;
      if (e.cancelable) e.preventDefault(); // sideways: the page does not scroll as well
      s.dx = dx;
      s.recent = [
        ...s.recent.filter((q) => e.timeStamp - q.t < 100),
        { x: p.clientX, t: e.timeStamp },
      ];
      const el = page();
      if (el && !reduced()) {
        const shown = neighbour(location.pathname, dx) ? dx : dx * SWIPE.resist;
        el.style.transform = `translateX(${shown}px)`;
      }
    };

    const onEnd = (e: TouchEvent) => {
      const track = s;
      s = null;
      if (!track || track.dir !== 'x') return;
      const p = e.changedTouches[0];
      const dx = p ? p.clientX - track.x : track.dx;
      const first = track.recent[0];
      const v =
        first && p && e.timeStamp > first.t ? (p.clientX - first.x) / (e.timeStamp - first.t) : 0;
      const to = swipeTarget(location.pathname, dx, e.timeStamp - track.t, window.innerWidth, v);
      const el = page();
      if (reduced() || !el || !el.animate) {
        reset(el);
        if (to) navigate(to);
        return;
      }
      const from = el.style.transform || 'translateX(0)';
      busy = true;
      if (!to) {
        // Short of a swipe: slide back.
        reset(el);
        const a = el.animate([{ transform: from }, { transform: 'translateX(0)' }], {
          duration: BACK_MS,
          easing: EASE_OUT,
        });
        a.onfinish = a.oncancel = () => (busy = false);
        return;
      }
      // Both pages move together: the old one (a still copy) leaves as the new one comes in.
      const width = el.getBoundingClientRect().width;
      const side = dx < 0 ? -1 : 1;
      leaving(el, dx, side * width);
      reset(el);
      entering = dx - side * width;
      navigate(to);
      busy = false;
      // Still here (the screen did not change): no slide in.
      requestAnimationFrame(() => {
        if (page() === el) entering = null;
      });
    };

    const onCancel = () => {
      if (s?.dir === 'x') reset(page());
      s = null;
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
    };
  }, []);
}
