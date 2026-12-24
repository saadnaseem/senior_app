import type { FieldChange } from '../shared/schedule';
import type { LogEntry } from '../shared/history';
import { formatHHMM, utcToLocal } from '../shared/tz';

/**
 * 001 FR-035 (IMP-018): the invite token in a pasted link ("https://…/join/<token>", with or
 * without the site, with spaces or a trailing slash), or null if there is none.
 */
export function inviteTokenFrom(text: string): string | null {
  const m = text.trim().match(/(?:^|\/)join\/([A-Za-z0-9_-]{8,200})\/?(?:[?#].*)?$/);
  return m ? m[1]! : null;
}

/** One log line in words, for the day's log (008 FR-704) and All activity (FR-711). */
export function logText(e: LogEntry, zone: string): string {
  const t = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  if (e.kind === 'dose') {
    const what = `${e.name} ${formatHHMM(e.hhmm)}`;
    if (e.action === 'undone') return `Undid ${what}`;
    // 003 FR-216.
    if (e.action === 'retimed') {
      return `Changed the time of ${what}${e.wasGivenAt ? ` from ${t(e.wasGivenAt)}` : ''} to ${e.givenAt ? t(e.givenAt) : '?'}`;
    }
    if (e.action === 'skipped') return `Skipped ${what}${e.reason ? ` (“${e.reason}”)` : ''}`;
    return `Marked ${what} given${e.givenAt ? ` at ${t(e.givenAt)}` : ''}${e.reading ? `: ${e.reading}` : ''}`;
  }
  const thing = e.kind === 'bp' ? 'BP ' : e.kind === 'urine' ? 'urine ' : '';
  // 004 FR-312/FR-313.
  if (e.action === 'changed') {
    return `Changed ${thing}${e.was ? `${e.was} to ` : 'to '}${e.value} at ${t(e.takenAt)}`;
  }
  const verb = { added: 'Added', removed: 'Removed', restored: 'Put back' }[e.action];
  return `${verb} ${thing}${e.value} at ${t(e.takenAt)}`;
}

/** "active now", "Active 5 min ago", "Active yesterday" (FR-013). */
export function lastActive(iso: string | null, now: Date = new Date()): string {
  if (!iso) return 'Not active yet';
  const diff = Math.max(0, now.getTime() - Date.parse(iso));
  const min = Math.floor(diff / 60_000);
  if (min < 2) return 'Active now';
  if (min < 60) return `Active ${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `Active ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Active yesterday';
  if (days < 30) return `Active ${days} days ago`;
  return `Active ${dayMonth(iso, now)}`;
}

/** "Dec 13", or "Dec 13, 2025" when it was another year (IMP-180: it read as this year's). */
function dayMonth(iso: string, now: Date): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Clock time on this phone, e.g. "8:15 PM". */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
}

/**
 * 001 FR-010, FR-065 (IMP-132): the words for a PIN lock. A pause of more than an hour is the
 * family-wide daily one, so it names the day and says who can help.
 */
export function lockedText(retryAt: string, now: number = Date.now()): string {
  const at = clockTime(retryAt);
  if (Date.parse(retryAt) - now <= 60 * 60_000) return `Too many tries. Try again at ${at}.`;
  const sameDay = new Date(retryAt).toDateString() === new Date(now).toDateString();
  return `Too many wrong PINs for this family, so joining is paused until ${at}${
    sameDay ? '' : ' tomorrow'
  }. Ask an admin in the family to help.`;
}

/** "just now", "5 min ago", "yesterday" (FR-108). */
export function ago(iso: string, now: Date = new Date()): string {
  const min = Math.floor(Math.max(0, now.getTime() - Date.parse(iso)) / 60_000);
  if (min < 2) return 'just now';
  if (min < 60) return `${min} min ago`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return dayMonth(iso, now);
}

const utcDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
};

/** "Sunday, December 6" for a care date. */
export function longDate(date: string): string {
  return utcDate(date).toLocaleDateString('en', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/** "6 December 2026" for a care date. */
export function dateWithYear(date: string): string {
  return utcDate(date).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Sun 6 Dec" for a care date. */
export function shortDate(date: string): string {
  return utcDate(date).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

const FIELD_LABEL: Record<FieldChange['field'], string> = {
  name: 'name',
  doseText: 'dose',
  usualBy: 'usually done by',
  times: 'times',
  unit: 'unit',
  range: 'limits',
  asNeeded: 'as-needed limits',
  highAlert: 'high-alert',
};

function show(v: FieldChange['before']): string {
  if (v === null) return 'none';
  if (Array.isArray(v)) return v.length ? v.map(formatHHMM).join(', ') : 'anytime';
  return `“${v}”`;
}

/** 002 FR-108, 008 FR-724: "added Insulin", "changed Insulin: times 8:00 AM → 9:00 AM". */
export function changeText(
  change: 'add' | 'edit' | 'stop',
  itemName: string,
  fields: FieldChange[],
): string {
  if (change === 'add') return `added ${itemName}`;
  if (change === 'stop') return `stopped ${itemName}`;
  // 002 FR-110 (IMP-284): "Start everything now" with nothing else edited.
  if (!fields.length) return `started the waiting change to ${itemName} early`;
  const parts = fields.map((f) => `${FIELD_LABEL[f.field]} ${show(f.before)} → ${show(f.after)}`);
  return `changed ${itemName}: ${parts.join('; ')}`;
}

/**
 * 001 FR-064 (daily review 2026-12-10): the one explanation of a bad invite link, the same whether
 * or not this phone is signed in. Links do not expire; a new link replaces the old one.
 */
export const BAD_LINK_TEXT =
  "This invite link isn't valid, or a newer link has replaced it. Ask someone in the family to send you the latest link.";

/**
 * T13b (live QA 8, DESIGN.md): green is only for a dose that was given. "Open again", "Alarm off"
 * and "Saved on …" are neutral information.
 */
export function noticeTone(text: string): 'success' | 'info' {
  return /^Marked given\b|\bgiven at \d/.test(text) ? 'success' : 'info';
}
