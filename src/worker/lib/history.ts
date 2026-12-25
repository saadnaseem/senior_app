import type { CustomSeries } from '../../shared/trends';
// 008-history: summaries, the day's log and the correction window, on the Worker.
import {
  HISTORY_PAGE,
  editableFrom,
  summarize,
  type DaySummary,
  type LogEntry,
} from '../../shared/history';
import { entryText, formatMl, reading } from '../../shared/measurements';
import { dosesOn, shownVersion, versionAt, type ItemVersion } from '../../shared/schedule';
import { reportDate } from '../../shared/report';
import { addDays, careDate, utcToLocal } from '../../shared/tz';
import { byVoice } from './db';
import { AppError } from './http';
import { loadItems } from './today';

/** A note after a value in a log line: ' (“…”)'. */
export const noted = (note: string | null | undefined) => (note ? ` (“${note}”)` : '');

/** An Other entry in a log line; FR-738: an as-needed dose is "given", not "Done". */
export function entryLine(
  item: { kind: string; versions: ItemVersion[] } | undefined,
  e: { value: number | null; unit: string | null; note: string | null; taken_at: string },
): string {
  const versions = item?.versions ?? [];
  const name = (versionAt(versions, Date.parse(e.taken_at)) ?? versions.at(-1))?.name ?? 'Entry';
  const what =
    item?.kind === 'medicine' ? ' (as needed): given' : `: ${entryText(e.value, e.unit)}`;
  return `${name}${what}${noted(e.note)}`;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type CircleLike = { id: string; time_zone: string; created_at: string };

export const startDate = (circle: CircleLike) => careDate(circle.created_at, circle.time_zone);

/** A day that exists in the chart: not before it started, not in the future. */
export function checkDay(date: string, circle: CircleLike, t: number): void {
  if (!DATE_RE.test(date) || addDays(date, 0) !== date) throw new AppError('day_unknown');
  // FR-739: say why.
  const start = startDate(circle);
  if (date < start)
    throw new AppError('day_unknown', {}, `The chart started on ${reportDate(start)}.`);
  if (date > careDate(t, circle.time_zone))
    throw new AppError('day_unknown', {}, 'That day has not happened yet.');
}

/** FR-707: changes are allowed only in the correction window (D-018). */
export function checkEditable(date: string, circle: CircleLike, t: number): void {
  checkDay(date, circle, t);
  if (date < editableFrom(careDate(t, circle.time_zone))) throw new AppError('too_old');
}

/** FR-701/FR-702: up to `count` day summaries ending at `last`, newest first. Three queries. */
export async function summaries(
  db: D1Database,
  circle: CircleLike,
  last: string,
  t: number,
  count = HISTORY_PAGE,
): Promise<{ days: DaySummary[]; more: boolean }> {
  const start = startDate(circle);
  if (last < start) return { days: [], more: false };
  const first = addDays(last, -(count - 1)) < start ? start : addDays(last, -(count - 1));
  const [items, recs, ms] = await Promise.all([
    loadItems(db, circle.id),
    db
      .prepare(
        `SELECT item_id, scheduled_at, status FROM dose_record
         WHERE circle_id = ? AND care_date BETWEEN ? AND ? AND undone_at IS NULL`,
      )
      .bind(circle.id, first, last)
      .all<{ item_id: string; scheduled_at: string; status: 'given' | 'skipped' }>(),
    db
      .prepare(
        `SELECT care_date, kind, volume_ml FROM measurement
         WHERE circle_id = ? AND care_date BETWEEN ? AND ? AND removed_at IS NULL`,
      )
      .bind(circle.id, first, last)
      .all<{ care_date: string; kind: 'bp' | 'urine'; volume_ml: number | null }>(),
  ]);
  const status = new Map(
    recs.results.map((r) => [`${r.item_id}|${Date.parse(r.scheduled_at)}`, r.status]),
  );
  const days: DaySummary[] = [];
  for (let date = last; date >= first; date = addDays(date, -1)) {
    const doses = items.flatMap((item) =>
      dosesOn(item.versions, date, circle.time_zone, (at) => status.has(`${item.id}|${at}`)).map(
        (d) => {
          const s = status.get(`${item.id}|${d.at}`);
          return { at: new Date(d.at).toISOString(), record: s ? { status: s } : null };
        },
      ),
    );
    const day = ms.results
      .filter((m) => m.care_date === date)
      .map((m) => ({ kind: m.kind, volumeMl: m.volume_ml }));
    days.push(summarize(date, doses, day, t));
  }
  return { days, more: first > start };
}

/** FR-704/FR-705: everything recorded for a care day, undone and removed included, oldest first. */
export async function dayLog(
  db: D1Database,
  circle: CircleLike,
  date: string,
): Promise<LogEntry[]> {
  const zone = circle.time_zone;
  const [items, recs, ms, entries] = await Promise.all([
    loadItems(db, circle.id),
    db
      .prepare(
        `SELECT r.item_id, r.scheduled_at, r.status, r.reason, r.given_at, r.recorded_at, r.undone_at,
                ${byVoice('r', 'a')} AS by_name, u.name AS undone_name, x.systolic, x.diastolic, x.pulse,
                r.entry_id, e.value AS e_value, e.unit AS e_unit
         FROM dose_record r JOIN member a ON a.id = r.recorded_by
         LEFT JOIN member u ON u.id = r.undone_by
         LEFT JOIN measurement x ON x.id = r.measurement_id
         LEFT JOIN custom_entry e ON e.id = r.entry_id
         WHERE r.circle_id = ? AND r.care_date = ?`,
      )
      .bind(circle.id, date)
      .all<{
        item_id: string;
        scheduled_at: string;
        status: 'given' | 'skipped';
        reason: string | null;
        given_at: string | null;
        recorded_at: string;
        undone_at: string | null;
        by_name: string;
        undone_name: string | null;
        systolic: number | null;
        diastolic: number | null;
        pulse: number | null;
        entry_id: string | null;
        e_value: number | null;
        e_unit: string | null;
      }>(),
    db
      .prepare(
        `SELECT x.id, x.replaces, x.replace_kind, x.kind, x.systolic, x.diastolic, x.pulse,
                x.volume_ml, x.note, x.taken_at, x.recorded_at,
                x.removed_at, ${byVoice('x', 'a')} AS by_name, u.name AS removed_name
         FROM measurement x JOIN member a ON a.id = x.recorded_by
         LEFT JOIN member u ON u.id = x.removed_by
         WHERE x.circle_id = ? AND x.care_date = ?`,
      )
      .bind(circle.id, date)
      .all<{
        id: string;
        replaces: string | null;
        replace_kind: 'edit' | 'undo' | null;
        kind: 'bp' | 'urine';
        systolic: number | null;
        diastolic: number | null;
        pulse: number | null;
        volume_ml: number | null;
        note: string | null;
        taken_at: string;
        recorded_at: string;
        removed_at: string | null;
        by_name: string;
        removed_name: string | null;
      }>(),
    // 012: custom entries that did not complete a dose (those show on the dose's line).
    db
      .prepare(
        `SELECT e.id, e.replaces, e.replace_kind, e.item_id, e.value, e.unit, e.note, e.taken_at,
                e.recorded_at, e.removed_at, ${byVoice('e', 'a')} AS by_name, u.name AS removed_name
         FROM custom_entry e JOIN member a ON a.id = e.recorded_by
         LEFT JOIN member u ON u.id = e.removed_by
         WHERE e.circle_id = ? AND e.care_date = ?
           AND NOT EXISTS (SELECT 1 FROM dose_record r WHERE r.entry_id = e.id)`,
      )
      .bind(circle.id, date)
      .all<{
        id: string;
        replaces: string | null;
        replace_kind: 'edit' | 'undo' | null;
        item_id: string;
        value: number | null;
        unit: string | null;
        note: string | null;
        taken_at: string;
        recorded_at: string;
        removed_at: string | null;
        by_name: string;
        removed_name: string | null;
      }>(),
  ]);

  // Time as scheduled that day; the name as the day's list shows it for that entry (002 FR-109).
  type Entry = { given_at: string | null; recorded_at: string };
  const label = new Map<string, { hhmm: string; name: (r: Entry) => string }>();
  const logged = new Set(recs.results.map((r) => `${r.item_id}|${Date.parse(r.scheduled_at)}`));
  for (const item of items) {
    for (const d of dosesOn(item.versions, date, zone, (at) => logged.has(`${item.id}|${at}`))) {
      label.set(`${item.id}|${d.at}`, {
        hhmm: d.hhmm,
        name: (r) => {
          const record = { givenAt: r.given_at, recordedAt: r.recorded_at };
          return shownVersion(item.versions, d, { date, zone }, record, 0).name;
        },
      });
    }
  }
  const late = (at: string) => careDate(at, zone) > date;
  const log: LogEntry[] = [];
  // 003 FR-216: a time change undoes a given record and adds one at the same instant, by the
  // same person. Show that pair as one "retimed" line.
  const slot = (r: { item_id: string; scheduled_at: string }) =>
    `${r.item_id}|${Date.parse(r.scheduled_at)}`;
  const retimedFrom = new Map<(typeof recs.results)[number], (typeof recs.results)[number]>();
  for (const r of recs.results) {
    if (r.status !== 'given' || !r.undone_at) continue;
    const n = recs.results.find(
      (x) =>
        x !== r &&
        x.status === 'given' &&
        slot(x) === slot(r) &&
        x.recorded_at === r.undone_at &&
        x.by_name === r.undone_name,
    );
    if (n) retimedFrom.set(n, r);
  }
  const folded = new Set(retimedFrom.values());
  for (const r of recs.results) {
    const l = label.get(`${r.item_id}|${Date.parse(r.scheduled_at)}`);
    const base = {
      kind: 'dose' as const,
      name: l?.name(r) ?? items.find((i) => i.id === r.item_id)?.versions.at(-1)?.name ?? 'Dose',
      hhmm: l?.hhmm ?? utcToLocal(r.scheduled_at, zone).hhmm,
      givenAt: r.given_at,
      reason: r.reason,
      reading:
        r.systolic !== null ? reading(r) : r.entry_id ? entryText(r.e_value, r.e_unit) : null,
    };
    const was = retimedFrom.get(r);
    log.push({
      ...base,
      action: was ? 'retimed' : r.status,
      ...(was ? { wasGivenAt: was.given_at } : {}),
      at: r.recorded_at,
      by: r.by_name,
      late: late(r.recorded_at),
    });
    if (r.undone_at && !folded.has(r)) {
      log.push({
        ...base,
        action: 'undone',
        at: r.undone_at,
        by: r.undone_name ?? '',
        late: late(r.undone_at),
      });
    }
  }
  // 004 FR-312/FR-313: an Edit shows as one "changed" line (its old row's removal is folded in);
  // an Undo as "put back" after the removal.
  const rows = [
    ...ms.results.map((m) => ({
      ...m,
      kind: m.kind,
      // 004 FR-320: a note shows as it does on an Other entry.
      value: `${m.kind === 'urine' ? formatMl(m.volume_ml ?? 0) : reading(m)}${noted(m.note)}`,
    })),
    ...entries.results.map((e) => ({
      ...e,
      kind: 'custom' as const,
      value: entryLine(
        items.find((i) => i.id === e.item_id),
        e,
      ),
    })),
  ];
  const valueOf = new Map(rows.map((r) => [r.id, r.value]));
  const edited = new Set(rows.filter((r) => r.replace_kind === 'edit').map((r) => r.replaces));
  for (const r of rows) {
    const base = { kind: r.kind, value: r.value, takenAt: r.taken_at };
    const was = r.replaces ? valueOf.get(r.replaces) : undefined;
    log.push({
      ...base,
      ...(r.replace_kind === 'edit' && was !== undefined ? { was } : {}),
      action:
        r.replace_kind === 'edit' ? 'changed' : r.replace_kind === 'undo' ? 'restored' : 'added',
      at: r.recorded_at,
      by: r.by_name,
      late: late(r.recorded_at),
    });
    if (r.removed_at && !edited.has(r.id)) {
      log.push({
        ...base,
        action: 'removed',
        at: r.removed_at,
        by: r.removed_name ?? '',
        late: late(r.removed_at),
      });
    }
  }
  return log.sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * 012 FR-1108, FR-1109: live entries of "Other" items in [from, to], one series per item and
 * unit (a unit change starts a new series, so numbers in different units never share a chart).
 */
export async function customSeries(
  db: D1Database,
  circleId: string,
  from: string,
  to: string,
): Promise<CustomSeries[]> {
  const { results } = await db
    .prepare(
      `SELECT e.item_id, e.value, e.unit, e.note, e.taken_at,
              (SELECT v.name FROM care_item_version v WHERE v.item_id = e.item_id
               ORDER BY v.version DESC LIMIT 1) AS name,
              (SELECT i.is_custom = 0 FROM care_item i WHERE i.id = e.item_id) AS is_med
       FROM custom_entry e
       WHERE e.circle_id = ? AND e.care_date BETWEEN ? AND ? AND e.removed_at IS NULL
       ORDER BY e.taken_at, e.rowid`,
    )
    .bind(circleId, from, to)
    .all<{
      item_id: string;
      value: number | null;
      unit: string | null;
      note: string | null;
      taken_at: string;
      name: string;
      is_med: number;
    }>();
  const series = new Map<string, CustomSeries>();
  for (const r of results) {
    const key = `${r.item_id}|${r.unit ?? ''}`;
    let s = series.get(key);
    if (!s) {
      s = {
        itemId: r.item_id,
        name: r.name,
        unit: r.unit,
        ...(r.is_med ? { given: true } : {}),
        points: [],
      };
      series.set(key, s);
    }
    s.points.push({ takenAt: r.taken_at, value: r.value, note: r.note });
  }
  return [...series.values()].sort((a, b) => a.name.localeCompare(b.name));
}
