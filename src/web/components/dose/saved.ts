import { longDate } from '../../format';

/**
 * 004 FR-343 (IMP-274): what a screen says once a reading is saved: the value when the
 * sheet gives it ("130/85"), and where to find it when it is out of view. `shown` is the care day
 * on the screen, `day` the one it was saved on. Null when a day page has nothing to add.
 */
export function savedOn(
  screen: 'today' | 'day',
  shown: string | undefined,
  day?: string,
  what?: string,
): string | null {
  const saved = what ? `Saved ${what}` : 'Saved';
  if (day && shown && day !== shown)
    return `${saved} on ${longDate(day)}. ${screen === 'today' ? 'It is in History.' : "It is on that day's page."}`;
  // T13b (live QA 7): on Today the new entry is further down, out of view.
  if (screen === 'today') return `${saved}. It is in the readings further down.`;
  return what ? `${saved}.` : null;
}
