import {
  dosesOn,
  parseRange,
  versionAt,
  type ItemKind,
  type ItemVersion,
} from '../../shared/schedule';
import { entryText, reading } from '../../shared/measurements';
import { compareDoses, doseState, type Dose, type DoseRecord } from '../../shared/today';
import { careDate, doseInstant, formatHHMM, utcToLocal } from '../../shared/tz';
import { AppError } from './http';

/** 012: custom items are stored as kind 'medicine' with is_custom = 1 (see migration 0006). */
export const KIND_SQL = "CASE WHEN i.is_custom = 1 THEN 'custom' ELSE i.kind END";
/** 002 FR-136: the kind as people see it, for the export (an Exercise item is an Other one). */
export const KIND_SHOWN_SQL =
  "CASE WHEN i.is_exercise = 1 THEN 'exercise' WHEN i.is_custom = 1 THEN 'custom' ELSE i.kind END";

export interface ItemHistory {
  id: string;
  kind: ItemKind;
  /** 002 FR-136. */
  exercise: boolean;
  versions: ItemVersion[];
}

/** Every item the circle ever had, with all its versions (stopped ones too: CON-201). */
export async function loadItems(db: D1Database, circleId: string): Promise<ItemHistory[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, ${KIND_SQL} AS kind, i.is_exercise, v.version, v.name, v.dose_text, v.usual_by, v.times, v.effective_from, v.change, v.unit, v.value_range
       FROM care_item i JOIN care_item_version v ON v.item_id = i.id
       WHERE i.circle_id = ? ORDER BY i.created_at, i.rowid, v.version`,
    )
    .bind(circleId)
    .all<{
      id: string;
      kind: ItemKind;
      is_exercise: number;
      version: number;
      name: string;
      dose_text: string | null;
      usual_by: string | null;
      times: string;
      effective_from: string;
      change: ItemVersion['change'];
      unit: string | null;
      value_range: string | null;
    }>();
  const byId = new Map<string, ItemHistory>();
  for (const r of results) {
    let item = byId.get(r.id);
    if (!item) {
      item = { id: r.id, kind: r.kind, exercise: r.is_exercise === 1, versions: [] };
      byId.set(r.id, item);
    }
    item.versions.push({
      version: r.version,
      name: r.name,
      doseText: r.dose_text,
      usualBy: r.usual_by,
      times: JSON.parse(r.times) as string[],
      effectiveFrom: r.effective_from,
      change: r.change,
      unit: r.unit,
      range: parseRange(r.value_range),
    });
  }
  return [...byId.values()];
}

export interface RecordRow {
  id: string;
  item_id: string;
  scheduled_at: string;
  status: 'given' | 'skipped';
  reason: string | null;
  given_at: string | null;
  recorded_at: string;
  by_name: string;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  entry_id: string | null;
  e_value: number | null;
  e_unit: string | null;
  e_note: string | null;
  /** 004 FR-320: the note on a BP reading that completed the check. */
  x_note: string | null;
}

/** NFR-208: the statement on its own, so a write can carry its read-back in the same batch. */
export function liveRecordsStmt(db: D1Database, circleId: string, date: string) {
  return db
    .prepare(
      `SELECT r.id, r.item_id, r.scheduled_at, r.status, r.reason, r.given_at, r.recorded_at,
              m.name AS by_name, x.systolic, x.diastolic, x.pulse, x.note AS x_note,
              r.entry_id, e.value AS e_value, e.unit AS e_unit, e.note AS e_note
       FROM dose_record r JOIN member m ON m.id = r.recorded_by
       LEFT JOIN measurement x ON x.id = r.measurement_id
       LEFT JOIN custom_entry e ON e.id = r.entry_id
       WHERE r.circle_id = ? AND r.care_date = ? AND r.undone_at IS NULL`,
    )
    .bind(circleId, date);
}

export async function liveRecords(db: D1Database, circleId: string, date: string) {
  const { results } = await liveRecordsStmt(db, circleId, date).all<RecordRow>();
  return results;
}

export const toRecord = (r: RecordRow): DoseRecord => ({
  id: r.id,
  status: r.status,
  by: r.by_name,
  at: r.recorded_at,
  givenAt: r.given_at,
  // 012: a custom dose's note shows where a skip reason would; 004 FR-320: a BP check's too.
  reason: r.reason ?? r.e_note ?? r.x_note,
  reading: r.systolic !== null ? reading(r) : r.entry_id ? entryText(r.e_value, r.e_unit) : null,
});

export const doseKey = (itemId: string, at: number) => `${itemId}|${at}`;

/** The checklist for one care date (FR-201, FR-202). */
export async function dosesFor(
  db: D1Database,
  circle: { id: string; time_zone: string },
  date: string,
  now: number,
  /** Items already being loaded, so two days can share one query (003 FR-221). */
  itemsLoad?: Promise<ItemHistory[]>,
): Promise<Dose[]> {
  const [items, records] = await Promise.all([
    itemsLoad ?? loadItems(db, circle.id),
    liveRecords(db, circle.id, date),
  ]);
  return buildDoses(items, records, circle, date, now);
}

/** The checklist for one care date from rows already loaded (NFR-208: no query here). */
export function buildDoses(
  items: ItemHistory[],
  records: RecordRow[],
  circle: { time_zone: string },
  date: string,
  now: number,
): Dose[] {
  const recs = new Map(records.map((r) => [doseKey(r.item_id, Date.parse(r.scheduled_at)), r]));
  const doses: Dose[] = [];
  for (const item of items) {
    const recorded = (at: number) => recs.has(doseKey(item.id, at));
    for (const d of dosesOn(item.versions, date, circle.time_zone, recorded)) {
      const r = recs.get(doseKey(item.id, d.at));
      doses.push({
        itemId: item.id,
        kind: item.kind,
        exercise: item.exercise,
        name: d.version.name,
        doseText: d.version.doseText,
        usualBy: d.version.usualBy,
        unit: d.version.unit,
        range: d.version.range ?? null,
        hhmm: d.hhmm,
        at: new Date(d.at).toISOString(),
        state: doseState(d.at, r ?? null, now),
        record: r ? toRecord(r) : null,
      });
    }
  }
  return doses.sort(compareDoses);
}

/** A dose on the schedule, or `dose_unknown` (003 FR-212). */
export async function findDose(
  db: D1Database,
  circle: { id: string; time_zone: string },
  itemId: string,
  atIso: string,
  t: number,
) {
  const at = Date.parse(atIso);
  if (Number.isNaN(at)) throw new AppError('dose_unknown');
  const date = careDate(at, circle.time_zone);
  const [items, records] = await Promise.all([
    loadItems(db, circle.id),
    liveRecords(db, circle.id, date),
  ]);
  const doses = buildDoses(items, records, circle, date, t);
  const dose = doses.find((d) => d.itemId === itemId && Date.parse(d.at) === at);
  if (!dose) throw new AppError('dose_unknown');
  return { dose, date, items };
}

/**
 * 003 FR-240 (improvements IMP-037): the dose after a write that has already succeeded. If it is
 * no longer on the schedule (its item was stopped or its time edited away after it was marked,
 * and the write just took away the record that kept it there), it is built from the record and
 * the item's versions instead of failing with `dose_unknown`.
 */
export async function doseAfterWrite(
  db: D1Database,
  circle: { id: string; time_zone: string },
  itemId: string,
  atIso: string,
  careDay: string,
  t: number,
): Promise<Dose> {
  const [items, records] = await Promise.all([
    loadItems(db, circle.id),
    liveRecords(db, circle.id, careDay),
  ]);
  return doseFromRows(items, records, circle, itemId, atIso, careDay, t);
}

/** FR-240 from rows already loaded: the read-back that came in the write's own batch (NFR-208). */
export function doseFromRows(
  items: ItemHistory[],
  records: RecordRow[],
  circle: { id: string; time_zone: string },
  itemId: string,
  atIso: string,
  careDay: string,
  t: number,
): Dose {
  const at = Date.parse(atIso);
  const doses = buildDoses(items, records, circle, careDay, t);
  const found = doses.find((d) => d.itemId === itemId && Date.parse(d.at) === at);
  if (found) return found;
  const item = items.find((i) => i.id === itemId);
  const versions = item?.versions ?? [];
  // The version that scheduled it: the newest one, taking effect by then, that has this time.
  const byTime = [...versions]
    .sort((a, b) => b.version - a.version)
    .flatMap((v) => v.times.map((hhmm) => ({ v, hhmm })))
    .find(
      ({ v, hhmm }) =>
        v.change !== 'stop' &&
        Date.parse(v.effectiveFrom) <= at &&
        doseInstant(careDay, hhmm, circle.time_zone) === at,
    );
  const v = byTime?.v ?? versionAt(versions, at) ?? versions.at(-1);
  return {
    itemId,
    kind: item?.kind ?? 'medicine',
    exercise: item?.exercise ?? false,
    name: v?.name ?? 'Dose',
    doseText: v?.doseText ?? null,
    usualBy: v?.usualBy ?? null,
    unit: v?.unit ?? null,
    range: v?.range ?? null,
    hhmm: byTime?.hhmm ?? utcToLocal(at, circle.time_zone).hhmm,
    at: new Date(at).toISOString(),
    state: doseState(at, null, t),
    record: null,
  };
}

/** 003 FR-206: the error for a dose someone else already recorded, naming them. */
export async function doseTaken(
  db: D1Database,
  circle: { time_zone: string },
  itemId: string,
  at: string,
): Promise<AppError> {
  const prev = await db
    .prepare(
      `SELECT r.recorded_at, m.name FROM dose_record r JOIN member m ON m.id = r.recorded_by
       WHERE r.item_id = ? AND r.scheduled_at = ? AND r.undone_at IS NULL`,
    )
    .bind(itemId, at)
    .first<{ recorded_at: string; name: string }>();
  const when = prev ? formatHHMM(utcToLocal(prev.recorded_at, circle.time_zone).hhmm) : '';
  return new AppError(
    'dose_taken',
    { by: prev?.name ?? null },
    prev ? `${prev.name} already recorded this at ${when}.` : undefined,
  );
}
