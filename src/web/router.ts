import { useEffect, useState } from 'react';
import { afterSheetStep, onSheetStep } from './sheetHistory';

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (!mayLeave()) return;
  afterSheetStep(() => move(to, opts));
}

/** 018 FR-1860: a screen was opened from another one here, so Back has somewhere to go. */
let pushed = 0;
export const canGoBack = () => pushed > 0;

function move(to: string, opts: { replace?: boolean }): void {
  // 003 FR-287: moving on from an open sheet takes the place of the sheet's step.
  // IMP-337: a tap on the tab already open adds no step, so Back still leaves in one press.
  const here = to === location.pathname + location.search;
  if (opts.replace || here || onSheetStep()) history.replaceState(null, '', to);
  else {
    history.pushState(null, '', to);
    pushed++;
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export function useLocation(): { path: string; search: URLSearchParams } {
  const read = () => ({ path: location.pathname, search: new URLSearchParams(location.search) });
  const [loc, setLoc] = useState(read);
  useEffect(() => {
    const onPop = () => setLoc(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return loc;
}

export function useTitle(title: string): void {
  useEffect(() => {
    document.title = `${title} · seniorApp`;
  }, [title]);
}

/**
 * 002 FR-144 (daily review 2026-12-10): a form with typed changes asks "Discard changes?" before
 * the app moves away from it: through `navigate` (tabs, Cancel), the phone's Back (popstate) or
 * closing the page. One guard at a time; the form that set it releases it before its own save
 * moves on.
 */
export const DISCARD = 'Discard changes? What you typed is not saved.';

let leaveGuard: string | null = null;

export function releaseLeaveGuard(): void {
  leaveGuard = null;
}

/** NFR-215: a form with typed changes is open. */
export const hasUnsavedForm = () => leaveGuard !== null;

function mayLeave(): boolean {
  if (!leaveGuard) return true;
  if (!window.confirm(leaveGuard)) return false;
  leaveGuard = null;
  return true;
}

export function useLeaveGuard(dirty: boolean, message = DISCARD): void {
  useEffect(() => {
    if (!dirty) return;
    const here = location.pathname + location.search;
    leaveGuard = message;
    const onPop = () => {
      if (location.pathname + location.search === here || leaveGuard !== message) return;
      if (!mayLeave()) {
        // Stay: put the form's address back; the app's own listener then shows the form again.
        history.pushState(null, '', here);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (leaveGuard) e.preventDefault();
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      if (leaveGuard === message) leaveGuard = null;
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [dirty, message]);
}
