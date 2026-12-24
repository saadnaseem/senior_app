// 018 (D-037): the way to Google and back, as a full page (FR-1850: no popup, no Google script).
import { GOOGLE_RESULTS, type GoogleResult } from '../shared/google';

/** What the Google sheet is for: an admin tool needs Google, or a trip to Google just ended. */
export type GoogleAsk = 'needed' | Exclude<GoogleResult, 'in'>;

const FROM = 'cc_google_from';

/** Leaves for Google. The screen is remembered here: an invite link never goes to the server. */
export function startGoogle(): void {
  try {
    localStorage.setItem(FROM, location.pathname);
  } catch {
    /* private mode: it comes back to Today */
  }
  location.assign('/auth/google/start');
}

let returned: GoogleAsk | null = null;
export const googleReturn = () => returned;

/** FR-1854: `/google?r=…` becomes the screen it started from, before anything draws. */
export function takeGoogleReturn(): void {
  if (location.pathname !== '/google') return;
  const r = GOOGLE_RESULTS.find((x) => x === new URLSearchParams(location.search).get('r'));
  if (!r) return;
  let from = '/';
  try {
    const kept = localStorage.getItem(FROM);
    if (kept && /^\/(?![/\\])/.test(kept)) from = kept;
    localStorage.removeItem(FROM);
  } catch {
    /* private mode */
  }
  returned = r === 'in' ? null : r;
  // Signed in on a new phone: offered alerts first, as after joining (007 FR-614).
  history.replaceState(null, '', r === 'in' ? '/welcome' : r === 'link' ? '/family' : from);
}
