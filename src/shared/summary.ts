// 006 FR-506 to FR-509 (D-030): the evening summary sent to the family's Telegram group.
import { entryText, formatMl, reading, type LogItem, type Measurement } from './measurements';
import { OVERDUE_AFTER_MS, type Dose } from './today';
import { formatHHMM, utcToLocal } from './tz';

/** FR-508: the hours an admin may pick (local, 24-hour). */
export const SUMMARY_HOURS = [18, 19, 20, 21, 22, 23] as const;
export const SUMMARY_DEFAULT_HOUR = 21;
/** FR-509: a failed send is retried until this long after the summary hour. */
export const SUMMARY_WINDOW_MS = 60 * 60_000;
/** Telegram's limit for one message. */
export const SUMMARY_MAX = 4096;

export const hourText = (h: number) => formatHHMM(`${String(h).padStart(2, '0')}:00`);

/** "Sat 13 Dec" for a care date (YYYY-MM-DD). */
function dayText(date: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface SummaryInput {
  recipientName: string;
  date: string;
  zone: string;
  now: number;
  doses: Dose[];
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  logs: LogItem[];
  appUrl: string | null;
}

/**
 * FR-507: the day in plain words. Doses up to now are counted; later ones are "still to come".
 * Readings are listed as they are, never judged (004 FR-309).
 */
export function summaryText(s: SummaryInput): string {
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, s.zone).hhmm);
  const named = (d: Dose) => `${d.name} ${formatHHMM(d.hhmm)}`;
  const lines = [`${s.recipientName} · ${dayText(s.date)} · evening summary`];

  // IMP-170: a dose marked before its time (given early, or skipped ahead) counts too.
  // IMP-179: an unmarked dose is "not marked" only once it is overdue (30 minutes, D-014), as
  // on History; one that came due at the summary's own hour is "due now", not a miss.
  const overdueAt = (d: Dose) => Date.parse(d.at) + OVERDUE_AFTER_MS;
  const due = s.doses.filter((d) => d.record || overdueAt(d) <= s.now);
  const dueNow = s.doses.filter(
    (d) => !d.record && Date.parse(d.at) <= s.now && overdueAt(d) > s.now,
  );
  const later = s.doses.filter((d) => Date.parse(d.at) > s.now && !d.record);
  const given = due.filter((d) => d.record?.status === 'given');
  const skipped = due.filter((d) => d.record?.status === 'skipped');
  const open = due.filter((d) => !d.record);
  if (due.length) {
    const parts = [`${given.length} of ${due.length} given`];
    if (skipped.length) parts.push(`${skipped.length} skipped`);
    lines.push(`Doses: ${parts.join(' · ')}`);
  }
  for (const d of skipped)
    lines.push(`Skipped: ${named(d)}${d.record?.reason ? ` (${d.record.reason})` : ''}`);
  if (open.length) lines.push(`Not marked: ${open.map(named).join(', ')}`);
  if (dueNow.length) lines.push(`Due now: ${dueNow.map(named).join(', ')}`);
  if (later.length) lines.push(`Still to come: ${later.map(named).join(', ')}`);

  // BP: every reading of the day (a BP check's reading is one of them), latest first.
  const bp = s.bp
    .map((m) => ({ at: m.takenAt, text: reading(m) }))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  if (bp.length)
    lines.push(
      `BP: ${bp[0]!.text} at ${clock(bp[0]!.at)}${bp.length > 1 ? ` (${plural(bp.length, 'reading')} today)` : ''}`,
    );
  if (s.urine.length)
    lines.push(
      `Urine: ${formatMl(s.urineTotalMl)} (${plural(s.urine.length, 'entry', 'entries')})`,
    );

  // Other items: entries logged any time, and numbers that completed a timed dose.
  // IMP-170: keyed by item, not by name: two items may share a name.
  const other = new Map<string, { name: string; entries: string[] }>();
  const add = (id: string, name: string, text: string) =>
    other.set(id, { name, entries: [...(other.get(id)?.entries ?? []), text] });
  for (const d of due)
    if (d.kind === 'custom' && d.unit && d.record?.status === 'given' && d.record.reading)
      add(d.itemId, d.name, `${d.record.reading} at ${clock(d.record.givenAt ?? d.record.at)}`);
  const asNeeded = (l: LogItem) => Boolean(l.asNeeded || l.medicine);
  for (const l of s.logs.filter((x) => !asNeeded(x)))
    for (const e of l.entries)
      add(
        l.itemId,
        l.name,
        l.unit
          ? `${entryText(e.value, e.unit)} at ${clock(e.takenAt)}`
          : // 004 FR-351 (IMP-304): an entry with no number says its note, not only its time.
            `${e.note?.trim() || 'done'} at ${clock(e.takenAt)}`,
      );
  // 013 FR-1308: as-needed medicines given today, before the Other items.
  for (const l of s.logs.filter((x) => asNeeded(x) && x.entries.length))
    lines.push(
      `${l.name} (as needed): given at ${l.entries.map((e) => clock(e.takenAt)).join(', ')}`,
    );
  for (const { name, entries } of other.values()) lines.push(`${name}: ${entries.join('; ')}`);

  if (lines.length === 1) lines.push(`Nothing was logged today.`);
  // Telegram refuses a message over 4,096 characters: drop whole lines from the end and say so,
  // keeping the link.
  const link = s.appUrl ? `\n${s.appUrl}/` : '';
  let text = lines.join('\n');
  if (text.length + link.length > SUMMARY_MAX) {
    const more = '\n… more in the app';
    while (lines.length > 1 && lines.join('\n').length + more.length + link.length > SUMMARY_MAX)
      lines.pop();
    text = lines.join('\n') + more;
  }
  return text + link;
}
