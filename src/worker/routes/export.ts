import { byVoice } from '../lib/db';
// 011-export: every record, by name, from three queries (NFR-1001). No CSV or ZIP work here.
import { Hono } from 'hono';
import { limitsFrom } from '../../shared/asNeeded';
import type { ExportBody } from '../../shared/export';
import type { EmergencyInfo } from '../../shared/emergency';
import type { ItemKind, ItemVersion } from '../../shared/schedule';
import { careDate } from '../../shared/tz';
import { now, nowIso } from '../lib/clock';
import { AppError } from '../lib/http';
import { startDate } from '../lib/history';
import { KIND_SHOWN_SQL, flagFrom } from '../lib/today';
import { requireSession, type AppEnv } from '../lib/session';

export const exportData = new Hono<AppEnv>();
exportData.use('*', requireSession); // FR-1008

// FR-1002 – FR-1004, FR-1007: nothing secret is selected.
exportData.get('/', async (c) => {
  const circle = c.get('circle');
  const db = c.env.DB;
  // FR-1010 (IMP-251): one year of records, by care date. The first and the last year are open at
  // their outer end, so the years together hold every record whatever its date.
  const start = startDate(circle);
  const first = start.slice(0, 4);
  const last = careDate(now().getTime(), circle.time_zone).slice(0, 4);
  const year = c.req.query('year');
  if (year !== undefined && (!/^\d{4}$/.test(year) || year < first || year > last)) {
    throw new AppError('invalid_input', { fields: ['year'] });
  }
  const from = year === undefined || year === first ? '' : `${year}-01-01`;
  const to = year === undefined || year === last ? '9999-12-31' : `${year}-12-31`;
  const [versions, doses, readings, entries, emergency] = await Promise.all([
    db
      .prepare(
        `SELECT i.id, ${KIND_SHOWN_SQL} AS kind, v.version, v.change, v.name, v.dose_text, v.usual_by, v.times,
                v.unit, v.high_alert, v.gap_hours, v.max_per_day, v.effective_from, v.saved_at, m.name AS changed_by
         FROM care_item i
         JOIN care_item_version v ON v.item_id = i.id
         JOIN member m ON m.id = v.changed_by
         WHERE i.circle_id = ? ORDER BY i.created_at, i.rowid, v.version`,
      )
      .bind(circle.id)
      .all<{
        id: string;
        kind: ItemKind | 'exercise';
        version: number;
        change: ItemVersion['change'];
        name: string;
        dose_text: string | null;
        usual_by: string | null;
        times: string;
        unit: string | null;
        high_alert: number | null;
        gap_hours: number | null;
        max_per_day: number | null;
        effective_from: string;
        saved_at: string | null;
        changed_by: string;
      }>(),
    db
      .prepare(
        `SELECT r.item_id, r.scheduled_at, r.care_date, r.status, r.reason, r.given_at,
                r.recorded_at, r.undone_at, ${byVoice('r', 'm')} AS by_name, u.name AS undone_name
         FROM dose_record r
         JOIN member m ON m.id = r.recorded_by
         LEFT JOIN member u ON u.id = r.undone_by
         WHERE r.circle_id = ? AND r.care_date BETWEEN ? AND ? ORDER BY r.scheduled_at, r.recorded_at`,
      )
      .bind(circle.id, from, to)
      .all<{
        item_id: string;
        scheduled_at: string;
        care_date: string;
        status: 'given' | 'skipped';
        reason: string | null;
        given_at: string | null;
        recorded_at: string;
        undone_at: string | null;
        by_name: string;
        undone_name: string | null;
      }>(),
    db
      .prepare(
        `SELECT x.kind, x.systolic, x.diastolic, x.pulse, x.volume_ml, x.note, x.taken_at, x.care_date,
                x.recorded_at, x.removed_at, ${byVoice('x', 'm')} AS by_name, u.name AS removed_name
         FROM measurement x
         JOIN member m ON m.id = x.recorded_by
         LEFT JOIN member u ON u.id = x.removed_by
         WHERE x.circle_id = ? AND x.care_date BETWEEN ? AND ? ORDER BY x.taken_at, x.rowid`,
      )
      .bind(circle.id, from, to)
      .all<{
        kind: 'bp' | 'urine';
        systolic: number | null;
        diastolic: number | null;
        pulse: number | null;
        volume_ml: number | null;
        note: string | null;
        taken_at: string;
        care_date: string;
        recorded_at: string;
        removed_at: string | null;
        by_name: string;
        removed_name: string | null;
      }>(),
    db
      .prepare(
        `SELECT e.item_id, e.value, e.unit, e.note, e.taken_at, e.care_date, e.recorded_at,
                e.removed_at, ${byVoice('e', 'm')} AS by_name, u.name AS removed_name
         FROM custom_entry e
         JOIN member m ON m.id = e.recorded_by
         LEFT JOIN member u ON u.id = e.removed_by
         WHERE e.circle_id = ? AND e.care_date BETWEEN ? AND ? ORDER BY e.taken_at, e.rowid`,
      )
      .bind(circle.id, from, to)
      .all<{
        item_id: string;
        value: number | null;
        unit: string | null;
        note: string | null;
        taken_at: string;
        care_date: string;
        recorded_at: string;
        removed_at: string | null;
        by_name: string;
        removed_name: string | null;
      }>(),
    // 015 FR-1509 (D-041): every saved version of the emergency info, whatever the year.
    db
      .prepare(
        `SELECT e.version, e.data, e.saved_at, m.name AS saved_by
         FROM emergency_info e JOIN member m ON m.id = e.saved_by
         WHERE e.circle_id = ? ORDER BY e.version`,
      )
      .bind(circle.id)
      .all<{ version: number; data: string; saved_at: string; saved_by: string }>(),
  ]);

  const items = new Map<string, ExportBody['items'][number]>();
  for (const v of versions.results) {
    let item = items.get(v.id);
    if (!item) {
      item = { id: v.id, kind: v.kind, versions: [] };
      items.set(v.id, item);
    }
    item.versions.push({
      version: v.version,
      change: v.change,
      name: v.name,
      doseText: v.dose_text,
      usualBy: v.usual_by,
      times: JSON.parse(v.times) as string[],
      unit: v.unit,
      highAlert: flagFrom(v.high_alert),
      asNeeded: limitsFrom(v.kind, JSON.parse(v.times) as string[], v.gap_hours, v.max_per_day),
      effectiveFrom: v.effective_from,
      savedAt: v.saved_at,
      changedBy: v.changed_by,
    });
  }

  const body: ExportBody = {
    format: 1,
    recipientName: circle.recipient_name,
    timeZone: circle.time_zone,
    startDate: start,
    generatedAt: nowIso(),
    generatedBy: c.get('member').name,
    items: [...items.values()],
    doses: doses.results.map((r) => ({
      itemId: r.item_id,
      scheduledAt: r.scheduled_at,
      careDate: r.care_date,
      status: r.status,
      reason: r.reason,
      givenAt: r.given_at,
      by: r.by_name,
      recordedAt: r.recorded_at,
      undoneAt: r.undone_at,
      undoneBy: r.undone_name,
    })),
    readings: readings.results.map((m) => ({
      kind: m.kind,
      systolic: m.systolic,
      diastolic: m.diastolic,
      pulse: m.pulse,
      volumeMl: m.volume_ml,
      note: m.note,
      takenAt: m.taken_at,
      careDate: m.care_date,
      by: m.by_name,
      recordedAt: m.recorded_at,
      removedAt: m.removed_at,
      removedBy: m.removed_name,
    })),
    entries: entries.results.map((e) => ({
      itemId: e.item_id,
      value: e.value,
      unit: e.unit,
      note: e.note,
      takenAt: e.taken_at,
      careDate: e.care_date,
      by: e.by_name,
      recordedAt: e.recorded_at,
      removedAt: e.removed_at,
      removedBy: e.removed_name,
    })),
    emergency: emergency.results.map((e) => ({
      version: e.version,
      info: JSON.parse(e.data) as EmergencyInfo,
      savedAt: e.saved_at,
      savedBy: e.saved_by,
    })),
  };
  return c.json(body);
});
