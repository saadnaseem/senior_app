import { useEffect, useRef } from 'react';

/**
 * 003 FR-287 (IMP-258): an open sheet is one step in the phone's history, so Back closes the
 * sheet instead of leaving the page. The step has the page's own address and `{ sheet: true }`.
 *
 * One sheet often opens as another closes ("Given" then "Pick the time"), so the step is shared:
 * it is taken away only when, a moment after closing, no sheet is open. `navigate` replaces the
 * step instead of adding one after it (router.ts).
 */
const sheets: { onBack: () => void }[] = [];
/** The address the step was added on. */
let page = '';
/** Our own history.back() is on its way; the popstate it causes is not the person's Back. */
let leaving = false;
/** What asked to wait for that popstate. */
let waiting: (() => void)[] = [];

/** Runs now, or once a closed sheet's step is gone: a move made before that would be undone by it. */
export function afterSheetStep(run: () => void): void {
  if (leaving) waiting.push(run);
  else run();
}
function left(): void {
  leaving = false;
  const runs = waiting;
  waiting = [];
  for (const run of runs) run();
}

export const onSheetStep = (): boolean =>
  typeof history !== 'undefined' && Boolean((history.state as { sheet?: boolean } | null)?.sheet);

function addStep(): void {
  page = location.href;
  if (onSheetStep()) return;
  // Coming back to the page's own step must not scroll it: the message about what was just saved
  // may have been brought into view.
  history.scrollRestoration = 'manual';
  history.pushState({ sheet: true }, '');
}

function dropStep(): void {
  if (sheets.length || leaving) return;
  if (!onSheetStep()) {
    history.scrollRestoration = 'auto';
    return;
  }
  leaving = true;
  history.back();
}

function onPop(e: PopStateEvent): void {
  if (onSheetStep() || location.href !== page || !(leaving || sheets.length)) {
    if (leaving) left();
    return;
  }
  // The page has not changed, so nobody else needs to hear of it (it would fetch it again).
  // This listener is added first, before the app's own.
  e.stopImmediatePropagation();
  if (!leaving) return sheets.at(-1)!.onBack();
  // A sheet that opened while the last one's step was going gets its own.
  if (sheets.length) addStep();
  else history.scrollRestoration = 'auto';
  left();
}
if (typeof window !== 'undefined') window.addEventListener('popstate', onPop);

export function useSheetStep(onBack: () => void): void {
  const latest = useRef(onBack);
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    const me = { onBack: () => latest.current() };
    sheets.push(me);
    if (!leaving) addStep();
    return () => {
      sheets.splice(sheets.indexOf(me), 1);
      setTimeout(dropStep, 0);
    };
  }, []);
}
