import { limitsFrom } from '../../shared/asNeeded';
// 002 FR-108 and 008 FR-724 (IMP-070): schedule changes, as Recent changes and All activity show them.
import { diffVersions, parseRange } from '../../shared/schedule';
import type { ItemKind } from '../../shared/schedule';
import type { ScheduleChange } from '../../shared/types';
import { KIND_SQL, flagFrom } from './today';

/** When a change was made: saved_at, or effective_from for versions saved before it existed. */
export const CHANGE_AT = 'COALESCE(v.saved_at, v.effective_from)';

export const CHANGE_COLUMNS = `${CHANGE_AT} AS at, v.item_id, v.version, v.change, v.name, v.dose_text,
  v.usual_by, v.times, v.unit, v.value_range, ${KIND_SQL} AS kind, m.name AS member_name,
  p.name AS p_name, p.dose_text AS p_dose_text, p.usual_by AS p_usual_by, p.times AS p_times,
  p.unit AS p_unit, p.value_range AS p_range, v.gap_hours, v.max_per_day,
  p.gap_hours AS p_gap, p.max_per_day AS p_max,
  v.high_alert, p.high_alert AS p_high`;

export const CHANGE_FROM = `FROM care_item_version v
  JOIN care_item i ON i.id = v.item_id
  LEFT JOIN member m ON m.id = v.changed_by
  LEFT JOIN care_item_version p ON p.item_id = v.item_id AND p.version = v.version - 1`;

export interface ChangeRow {
  at: string;
  item_id: string;
  version: number;
  change: 'add' | 'edit' | 'stop';
  name: string;
  dose_text: string | null;
  usual_by: string | null;
  times: string;
  unit: string | null;
  value_range: string | null;
  kind: ItemKind;
  member_name: string | null;
  p_name: string | null;
  p_dose_text: string | null;
  p_usual_by: string | null;
  p_times: string | null;
  p_unit: string | null;
  p_range: string | null;
  gap_hours: number | null;
  max_per_day: number | null;
  p_gap: number | null;
  p_max: number | null;
  high_alert: number | null;
  p_high: number | null;
}

export function toChange(r: ChangeRow): ScheduleChange {
  const next = {
    name: r.name,
    doseText: r.dose_text,
    usualBy: r.usual_by,
    times: JSON.parse(r.times) as string[],
    unit: r.unit,
    range: parseRange(r.value_range),
    asNeeded: limitsFrom(r.kind, JSON.parse(r.times) as string[], r.gap_hours, r.max_per_day),
    highAlert: flagFrom(r.high_alert),
  };
  const prev =
    r.p_name === null
      ? null
      : {
          name: r.p_name,
          doseText: r.p_dose_text,
          usualBy: r.p_usual_by,
          times: JSON.parse(r.p_times ?? '[]') as string[],
          unit: r.p_unit,
          range: parseRange(r.p_range),
          asNeeded: limitsFrom(r.kind, JSON.parse(r.p_times ?? '[]') as string[], r.p_gap, r.p_max),
          highAlert: flagFrom(r.p_high),
        };
  return {
    at: r.at,
    memberName: r.member_name ?? '',
    itemName: r.name,
    kind: r.kind,
    change: r.change,
    fields: r.change === 'stop' ? [] : diffVersions(prev, next, r.kind),
  };
}
