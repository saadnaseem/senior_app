// 008-history: summaries, the day's log and the correction window, on the Worker.
import {
  HISTORY_PAGE,
  editableFrom,
  summarize,
  type DaySummary,
  type LogEntry,
} from '../../shared/history';
import { reading } from '../../shared/measurements';
import { dosesOn } from '../../shared/schedule';
import { addDays, careDate, utcToLocal } from '../../shared/tz';
import { AppError } from './http';
import { loadItems } from './today';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

type CircleLike = { id: string; time_zone: string; created_at: string };

export const startDate = (circle: CircleLike) => careDate(circle.created_at, circle.time_zone);

/** A day that exists in the chart: not before it started, not in the future. */
export function checkDay(date: string, circle: CircleLike, t: number): void {
  if (!DATE_RE.test(date) || addDays(date, 0) !== date) throw new AppError('day_unknown');
  if (date < startDate(circle) || date > careDate(t, circle.time_zone)) {
    throw new AppError('day_unknown');
  }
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
      dosesOn(item.versions, date, circle.time_zone).map((d) => {
        const s = status.get(`${item.id}|${d.at}`);
        return { at: new Date(d.at).toISOString(), record: s ? { status: s } : null };
      }),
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
  const [items, recs, ms] = await Promise.all([
    loadItems(db, circle.id),
    db
      .prepare(
        `SELECT r.item_id, r.scheduled_at, r.status, r.reason, r.given_at, r.recorded_at, r.undone_at,
                a.name AS by_name, u.name AS undone_name, x.systolic, x.diastolic, x.pulse
         FROM dose_record r JOIN member a ON a.id = r.recorded_by
         LEFT JOIN member u ON u.id = r.undone_by
         LEFT JOIN measurement x ON x.id = r.measurement_id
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
      }>(),
    db
      .prepare(
        `SELECT x.kind, x.systolic, x.diastolic, x.pulse, x.volume_ml, x.taken_at, x.recorded_at,
                x.removed_at, a.name AS by_name, u.name AS removed_name
         FROM measurement x JOIN member a ON a.id = x.recorded_by
         LEFT JOIN member u ON u.id = x.removed_by
         WHERE x.circle_id = ? AND x.care_date = ?`,
      )
      .bind(circle.id, date)
      .all<{
        kind: 'bp' | 'urine';
        systolic: number | null;
        diastolic: number | null;
        pulse: number | null;
        volume_ml: number | null;
        taken_at: string;
        recorded_at: string;
        removed_at: string | null;
        by_name: string;
        removed_name: string | null;
      }>(),
  ]);

  // Name and time as scheduled that day (the version in force then).
  const label = new Map<string, { name: string; hhmm: string }>();
  for (const item of items) {
    for (const d of dosesOn(item.versions, date, zone)) {
      label.set(`${item.id}|${d.at}`, { name: d.version.name, hhmm: d.hhmm });
    }
  }
  const late = (at: string) => careDate(at, zone) > date;
  const log: LogEntry[] = [];
  for (const r of recs.results) {
    const l = label.get(`${r.item_id}|${Date.parse(r.scheduled_at)}`) ?? {
      name: items.find((i) => i.id === r.item_id)?.versions.at(-1)?.name ?? 'Dose',
      hhmm: utcToLocal(r.scheduled_at, zone).hhmm,
    };
    const base = {
      kind: 'dose' as const,
      ...l,
      givenAt: r.given_at,
      reason: r.reason,
      reading: r.systolic !== null ? reading(r) : null,
    };
    log.push({
      ...base,
      action: r.status,
      at: r.recorded_at,
      by: r.by_name,
      late: late(r.recorded_at),
    });
    if (r.undone_at) {
      log.push({
        ...base,
        action: 'undone',
        at: r.undone_at,
        by: r.undone_name ?? '',
        late: late(r.undone_at),
      });
    }
  }
  for (const m of ms.results) {
    const value = m.kind === 'urine' ? `${m.volume_ml} mL` : reading(m);
    const base = { kind: m.kind, value, takenAt: m.taken_at };
    log.push({
      ...base,
      action: 'added',
      at: m.recorded_at,
      by: m.by_name,
      late: late(m.recorded_at),
    });
    if (m.removed_at) {
      log.push({
        ...base,
        action: 'removed',
        at: m.removed_at,
        by: m.removed_name ?? '',
        late: late(m.removed_at),
      });
    }
  }
  return log.sort((a, b) => a.at.localeCompare(b.at));
}
