// 010-report: one report from three queries (NFR-901), with the 008 counting rules (FR-908).
import {
  LATE_REPORT_MIN,
  byDateTime,
  medicineList,
  type MedicineListBody,
  type ReportBody,
  type ReportItem,
} from '../../shared/report';
import { dosesOn, shownVersion } from '../../shared/schedule';
import { OVERDUE_AFTER_MS } from '../../shared/today';
import { addDays, careDate, utcToLocal } from '../../shared/tz';
import { customSeries } from './history';
import { loadItems } from './today';

type CircleLike = { id: string; time_zone: string; recipient_name: string };

export async function buildReport(
  db: D1Database,
  circle: CircleLike,
  from: string,
  to: string,
  t: number,
  by: string,
): Promise<ReportBody> {
  const zone = circle.time_zone;
  const [items, recs, ms, custom] = await Promise.all([
    loadItems(db, circle.id),
    db
      .prepare(
        `SELECT r.item_id, r.scheduled_at, r.care_date, r.status, r.reason, r.given_at, r.recorded_at,
                m.name AS by_name
         FROM dose_record r JOIN member m ON m.id = r.recorded_by
         WHERE r.circle_id = ? AND r.care_date BETWEEN ? AND ? AND r.undone_at IS NULL
         ORDER BY r.scheduled_at`,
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
        by_name: string;
      }>(),
    db
      .prepare(
        `SELECT kind, systolic, diastolic, pulse, volume_ml, note, taken_at, care_date FROM measurement
         WHERE circle_id = ? AND care_date BETWEEN ? AND ? AND removed_at IS NULL
         ORDER BY taken_at, rowid`,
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
      }>(),
    customSeries(db, circle.id, from, to), // 012 FR-1109
  ]);

  const recByDose = new Map(
    recs.results.map((r) => [`${r.item_id}|${Date.parse(r.scheduled_at)}`, r]),
  );
  const label = new Map<string, { name: string; hhmm: string }>();
  const rows = new Map<string, ReportItem>();
  const latestName = new Map<string, string>();
  const notMarked: ReportBody['notMarked'] = [];
  const late: ReportBody['late'] = [];
  for (let date = from; date <= to; date = addDays(date, 1)) {
    for (const item of items) {
      const recorded = (at: number) => recByDose.has(`${item.id}|${at}`); // FR-117
      for (const d of dosesOn(item.versions, date, zone, recorded)) {
        const key = `${item.id}|${d.at}`;
        const r = recByDose.get(key);
        // 002 FR-109 (IMP-286): the name and dose text as the day's list shows them.
        const text = shownVersion(
          item.versions,
          d,
          { date, zone },
          r ? { givenAt: r.given_at, recordedAt: r.recorded_at } : null,
          t,
        );
        label.set(key, { name: text.name, hhmm: d.hhmm });
        latestName.set(item.id, d.version.name); // FR-903: latest name in the range
        if (!r && d.at + OVERDUE_AFTER_MS > t) continue; // not due yet (008 FR-702)
        let row = rows.get(item.id);
        if (!row) {
          row = {
            itemId: item.id,
            name: d.version.name,
            kind: item.kind,
            due: 0,
            given: 0,
            skipped: 0,
            notMarked: 0,
          };
          rows.set(item.id, row);
        }
        row.due++;
        if (r?.status === 'given') {
          row.given++;
          // FR-921: given an hour or more after its time.
          const minutes = r.given_at ? Math.round((Date.parse(r.given_at) - d.at) / 60_000) : 0;
          if (minutes >= LATE_REPORT_MIN)
            late.push({
              date,
              hhmm: d.hhmm,
              name: text.name,
              givenAt: r.given_at!,
              minutes,
              by: r.by_name,
            });
        } else if (r?.status === 'skipped') row.skipped++;
        else {
          row.notMarked++;
          notMarked.push({
            date,
            hhmm: d.hhmm,
            name: text.name,
            doseText: text.doseText,
          });
        }
      }
    }
  }
  const list = [...rows.values()].map((r) => ({ ...r, name: latestName.get(r.itemId) ?? r.name }));
  const totals = { due: 0, given: 0, skipped: 0, notMarked: 0 };
  for (const r of list) {
    totals.due += r.due;
    totals.given += r.given;
    totals.skipped += r.skipped;
    totals.notMarked += r.notMarked;
  }

  const skips = recs.results
    .filter((r) => r.status === 'skipped')
    .map((r) => {
      const l = label.get(`${r.item_id}|${Date.parse(r.scheduled_at)}`);
      return {
        date: r.care_date,
        hhmm: l?.hhmm ?? utcToLocal(r.scheduled_at, zone).hhmm,
        name: l?.name ?? rows.get(r.item_id)?.name ?? 'Dose',
        reason: r.reason,
        by: r.by_name,
      };
    });

  const urineByDay = new Map<string, { date: string; totalMl: number; entries: number }>();
  const bp: ReportBody['bp'] = [];
  for (const m of ms.results) {
    if (m.kind === 'bp') {
      bp.push({
        takenAt: m.taken_at,
        systolic: m.systolic!,
        diastolic: m.diastolic!,
        pulse: m.pulse,
        ...(m.note ? { note: m.note } : {}), // 004 FR-320
      });
    } else {
      const u = urineByDay.get(m.care_date) ?? { date: m.care_date, totalMl: 0, entries: 0 };
      u.totalMl += m.volume_ml ?? 0;
      u.entries++;
      urineByDay.set(m.care_date, u);
    }
  }

  return {
    recipientName: circle.recipient_name,
    timeZone: zone,
    from,
    to,
    generatedAt: new Date(t).toISOString(),
    generatedBy: by,
    items: list,
    totals,
    skips,
    // FR-935 (IMP-129): in date and time order, not item by item within a day.
    notMarked: notMarked.sort(byDateTime),
    late: late.sort(byDateTime),
    ...scheduleOf(items, from, to, zone),
    bp,
    urine: [...urineByDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    custom,
  };
}

/**
 * FR-922 (review finding 8): what was scheduled when the range ends (name, dose, times), and each
 * change made within the range, from the item versions.
 */
function scheduleOf(
  items: Awaited<ReturnType<typeof loadItems>>,
  from: string,
  to: string,
  zone: string,
): Pick<ReportBody, 'schedule' | 'changes'> {
  const schedule: ReportBody['schedule'] = [];
  const changes: ReportBody['changes'] = [];
  for (const item of items) {
    const inForce = [...item.versions]
      .filter((v) => careDate(Date.parse(v.effectiveFrom), zone) <= to)
      .sort((a, b) => b.version - a.version)[0];
    // 013: an as-needed medicine is listed too, with its limits.
    if (inForce && inForce.change !== 'stop' && (inForce.times.length || inForce.asNeeded))
      schedule.push({
        name: inForce.name,
        kind: item.kind,
        doseText: inForce.doseText,
        times: inForce.times,
        ...(inForce.asNeeded ? { asNeeded: inForce.asNeeded } : {}),
      });
    for (const v of item.versions) {
      const date = careDate(Date.parse(v.effectiveFrom), zone);
      if (date < from || date > to) continue;
      changes.push({ date, name: v.name, change: v.change, doseText: v.doseText, times: v.times });
    }
  }
  changes.sort((a, b) => a.date.localeCompare(b.date));
  return { schedule, changes };
}

/**
 * FR-938, FR-939 (IMP-303): the medicine list, from two queries. Read only: nothing is stored.
 * "Last given" is the latest live given dose, set-time (dose_record) or as-needed (custom_entry).
 */
export async function buildMedicineList(
  db: D1Database,
  circle: CircleLike,
  t: number,
  by: string,
): Promise<MedicineListBody> {
  const now = new Date(t).toISOString();
  const [items, last] = await Promise.all([
    loadItems(db, circle.id),
    db
      .prepare(
        `SELECT item_id, MAX(at) AS at FROM (
           SELECT item_id, given_at AS at FROM dose_record
           WHERE circle_id = ?1 AND status = 'given' AND undone_at IS NULL AND given_at <= ?2
           UNION ALL
           SELECT item_id, taken_at AS at FROM custom_entry
           WHERE circle_id = ?1 AND removed_at IS NULL AND taken_at <= ?2
         ) GROUP BY item_id`,
      )
      .bind(circle.id, now)
      .all<{ item_id: string; at: string }>(),
  ]);
  return {
    recipientName: circle.recipient_name,
    timeZone: circle.time_zone,
    generatedAt: now,
    generatedBy: by,
    items: medicineList(items, new Map(last.results.map((r) => [r.item_id, r.at])), t),
  };
}
