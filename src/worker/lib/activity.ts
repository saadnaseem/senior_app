// 008-history FR-711 (IMP-006): every care day's log as one feed, newest first.
import { byVoice } from './db';
import {
  ACTIVITY_PAGE,
  activityCursor,
  type ActivityEntry,
  type ActivityFilter,
} from '../../shared/history';
import {
  entryText,
  formatMl,
  reading,
  urineAmountsOf,
  urineAmountsText,
} from '../../shared/measurements';
import { dosesOn, shownVersion } from '../../shared/schedule';
import { careDate, utcToLocal } from '../../shared/tz';
import { entryLine, noted, startDate } from './history';
import { loadItems } from './today';
import { CHANGE_AT, CHANGE_COLUMNS, CHANGE_FROM, toChange, type ChangeRow } from './changes';

type CircleLike = {
  id: string;
  time_zone: string;
  created_at: string;
  /** 004 FR-352: set (and never cleared) by the first change of the urine amounts. */
  urine_amounts?: string | null;
};
type Cursor = { at: string; key: string };

const PREFIXES = ['dg', 'du', 'ma', 'mr', 'ca', 'cr', 'sv', 'cs'] as const;
const CURSOR_RE = new RegExp(
  `^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?Z)~((?:${PREFIXES.join('|')}):[\\w-]+)$`,
);

/** A cursor made by `activityCursor`, or null if `before` is not one. */
export function parseActivityCursor(before: string): Cursor | null {
  const m = before.match(CURSOR_RE);
  return m && !Number.isNaN(Date.parse(m[1]!)) ? { at: m[1]!, key: m[2]! } : null;
}

type Row = { id: string; care_date: string; at: string; by_name: string | null };

type DoseRow = Row & {
  item_id: string;
  scheduled_at: string;
  status: 'given' | 'skipped';
  reason: string | null;
  given_at: string | null;
  recorded_at: string;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  entry_id: string | null;
  e_value: number | null;
  e_unit: string | null;
  /** 003 FR-216: the time before a time change, on the new record's line. */
  was_id: string | null;
  was_given_at: string | null;
};

type Values = {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volume_ml: number | null;
  note: string | null;
};

type MeasureRow = Row &
  Values & {
    kind: 'bp' | 'urine';
    taken_at: string;
    replace_kind: 'edit' | 'undo' | null;
    p_id: string | null;
    p_systolic: number | null;
    p_diastolic: number | null;
    p_pulse: number | null;
    p_volume_ml: number | null;
    p_note: string | null;
  };

type EntryRow = Row & {
  item_id: string;
  value: number | null;
  unit: string | null;
  note: string | null;
  taken_at: string;
  replace_kind: 'edit' | 'undo' | null;
  p_id: string | null;
  p_value: number | null;
  p_note: string | null;
  p_taken_at: string | null;
};

/** 004 FR-352: a row of circle_setting_change. */
type SettingRow = {
  id: string;
  setting: string;
  was: string | null;
  now: string;
  at: string;
  by_name: string | null;
};

/**
 * Rows whose line comes after the cursor, in (time DESC, key DESC) order; key = prefix:id.
 * `extra` is the filter's own conditions (FR-722), bound after the cursor and before the limit.
 */
const after = (ts: string, prefix: string, alias: string, extra = '') =>
  `${alias}.circle_id = ? AND ${alias}.care_date >= ? AND ${ts} IS NOT NULL
   AND (${ts} < ? OR (${ts} = ? AND ('${prefix}:' || ${alias}.id) < ?))${extra}
   ORDER BY ${ts} DESC, ${alias}.id DESC LIMIT ?`;

/** 004 FR-313: an Edit's removal is folded into its "changed" line. */
const notEdited = (table: string, alias: string) =>
  `NOT EXISTS (SELECT 1 FROM ${table} y WHERE y.replaces = ${alias}.id AND y.replace_kind = 'edit')`;

// 003 FR-216, FR-711 (IMP-357): a time change is a given record undone and another added for the
// same dose at the same instant by the same person. `a` is the old record, `b` the new one.
const retimePair = (a: string, b: string) =>
  `${a}.item_id = ${b}.item_id AND ${a}.scheduled_at = ${b}.scheduled_at AND ${a}.id != ${b}.id
   AND ${a}.status = 'given' AND ${b}.status = 'given'
   AND ${a}.undone_at = ${b}.recorded_at AND ${a}.undone_by = ${b}.recorded_by`;

/** `undone`: the "undone" lines, without the old half of a time change (it is on the new line). */
const doseSql = (ts: string, who: string, prefix: string, undone: boolean, extra = '') =>
  `SELECT r.id, r.care_date, ${ts} AS at, ${who === 'r.recorded_by' ? byVoice('r', 'm') : 'm.name'} AS by_name, r.item_id, r.scheduled_at, r.status,
          r.reason, r.given_at, r.recorded_at, x.systolic, x.diastolic, x.pulse,
          r.entry_id, e.value AS e_value, e.unit AS e_unit,
          ${undone ? 'NULL AS was_id, NULL AS was_given_at' : 'w.id AS was_id, w.given_at AS was_given_at'}
   FROM dose_record r LEFT JOIN member m ON m.id = ${who}
   LEFT JOIN measurement x ON x.id = r.measurement_id
   LEFT JOIN custom_entry e ON e.id = r.entry_id
   ${undone ? '' : `LEFT JOIN dose_record w ON ${retimePair('w', 'r')}`}
   WHERE ${undone ? `NOT EXISTS (SELECT 1 FROM dose_record n WHERE ${retimePair('r', 'n')}) AND ` : ''}${after(ts, prefix, 'r', extra)}`;

const measureSql = (ts: string, who: string, prefix: string, removed: boolean, extra = '') =>
  `SELECT x.id, x.care_date, ${ts} AS at, ${removed ? 'm.name' : byVoice('x', 'm')} AS by_name, x.kind, x.systolic, x.diastolic,
          x.pulse, x.volume_ml, x.note, x.taken_at, x.replace_kind, p.id AS p_id,
          p.systolic AS p_systolic, p.diastolic AS p_diastolic, p.pulse AS p_pulse,
          p.volume_ml AS p_volume_ml, p.note AS p_note
   FROM measurement x LEFT JOIN member m ON m.id = ${who}
   LEFT JOIN measurement p ON p.id = x.replaces AND x.replace_kind = 'edit'
   WHERE ${removed ? `${notEdited('measurement', 'x')} AND ` : ''}${after(ts, prefix, 'x', extra)}`;

// 012: entries that completed a dose show on the dose's line instead (as dayLog).
const entrySql = (ts: string, who: string, prefix: string, removed: boolean, extra = '') =>
  `SELECT e.id, e.care_date, ${ts} AS at, ${removed ? 'm.name' : byVoice('e', 'm')} AS by_name, e.item_id, e.value, e.unit, e.note,
          e.taken_at, e.replace_kind, p.id AS p_id, p.value AS p_value, p.note AS p_note,
          p.taken_at AS p_taken_at
   FROM custom_entry e LEFT JOIN member m ON m.id = ${who}
   LEFT JOIN custom_entry p ON p.id = e.replaces AND e.replace_kind = 'edit'
   WHERE NOT EXISTS (SELECT 1 FROM dose_record r WHERE r.entry_id = e.id)
     AND ${removed ? `${notEdited('custom_entry', 'e')} AND ` : ''}${after(ts, prefix, 'e', extra)}`;

const addAction = (k: 'edit' | 'undo' | null) =>
  k === 'edit' ? ('changed' as const) : k === 'undo' ? ('restored' as const) : ('added' as const);

// 004 FR-320: with its note, as an Other entry's.
const measureValue = (kind: 'bp' | 'urine', v: Values) =>
  `${kind === 'urine' ? formatMl(v.volume_ml ?? 0) : reading(v)}${noted(v.note)}`;

/**
 * FR-711, NFR-703: one page of every care day's log, newest first by when it was done.
 * Each kind of line (dose marked / undone, reading added / removed, entry added / removed) is one
 * query ordered by its own time, cut at the cursor and LIMITed, so a page is 7 queries (items + 6)
 * however many days the chart has: the newest `limit` lines overall are among the newest `limit`
 * of each kind.
 */
export async function activity(
  db: D1Database,
  circle: CircleLike,
  cursor: Cursor | null,
  limit = ACTIVITY_PAGE,
  filter: ActivityFilter = {},
): Promise<{ entries: ActivityEntry[]; more: boolean; next?: string }> {
  const zone = circle.time_zone;
  const c = cursor ?? { at: '9999', key: '' };
  // FR-725: plain "contains", any case. Not LIKE: D1 refuses a LIKE pattern over 50 bytes, so a
  // long search (or a short one in Arabic or Urdu) failed with a server error (IMP-166).
  const like = filter.q?.trim() || null;
  const has = (col: string) => `instr(lower(${col}), lower(?)) > 0`;
  const head = [circle.id, startDate(circle), c.at, c.at, c.key];
  // FR-722: each kind of line runs only if the filter can match it; its conditions are bound.
  const run = <T>(
    on: boolean,
    sql: (extra: string) => string,
    who: string,
    item: string | null,
    kind?: 'bp' | 'urine',
    text: string[] = [],
  ): Promise<T[]> => {
    if (!on) return Promise.resolve([]);
    let extra = '';
    const more: string[] = [];
    // FR-725: the search matches who did it, a note or reason, or the item's name (any version).
    if (like) {
      const parts = [...text, 'm.name'].map(has);
      if (item)
        parts.push(`${item} IN (SELECT item_id FROM care_item_version WHERE ${has('name')})`);
      extra += ` AND (${parts.join(' OR ')})`;
      more.push(...parts.map(() => like));
    }
    if (filter.who) {
      extra += ` AND ${who} = ?`;
      more.push(filter.who);
    }
    if (filter.item && item) {
      extra += ` AND ${item} = ?`;
      more.push(filter.item);
    }
    if (kind) {
      extra += ` AND x.kind = ?`;
      more.push(kind);
    }
    return db
      .prepare(sql(extra))
      .bind(...head, ...more, limit + 1)
      .all<T>()
      .then((r) => r.results);
  };
  const w = filter.what;
  const doses = !w || w === 'doses';
  // Readings have no item: an item filter keeps doses and that item's Other entries only.
  const bp = (!w || w === 'bp') && !filter.item;
  const urine = (!w || w === 'urine') && !filter.item;
  const other = !w || w === 'other' || w === 'doses';
  // FR-738: an as-needed dose is an entry of a medicine; Show has it under Doses.
  const custom = `(SELECT i.is_custom FROM care_item i WHERE i.id = e.item_id)`;
  const which = w === 'doses' ? ` AND ${custom} = 0` : w === 'other' ? ` AND ${custom} = 1` : '';
  const mKind = w === 'bp' || w === 'urine' ? w : undefined;
  // FR-724: schedule changes (added, changed, stopped), keyed sv:<item>_<version>.
  const schedule = !w || w === 'schedule';
  const svKey = `('sv:' || v.item_id || '_' || printf('%06d', v.version))`;
  const svExtra = [
    filter.who ? ' AND v.changed_by = ?' : '',
    filter.item ? ' AND v.item_id = ?' : '',
    like
      ? ` AND (${has('m.name')} OR v.item_id IN (SELECT item_id FROM care_item_version WHERE ${has('name')}))`
      : '',
  ].join('');
  const changes: Promise<ChangeRow[]> = schedule
    ? db
        .prepare(
          `SELECT ${CHANGE_COLUMNS} ${CHANGE_FROM}
           WHERE i.circle_id = ? AND (${CHANGE_AT} < ? OR (${CHANGE_AT} = ? AND ${svKey} < ?))${svExtra}
           ORDER BY ${CHANGE_AT} DESC, ${svKey} DESC LIMIT ?`,
        )
        .bind(
          circle.id,
          c.at,
          c.at,
          c.key,
          ...(filter.who ? [filter.who] : []),
          ...(filter.item ? [filter.item] : []),
          ...(like ? [like, like] : []),
          limit + 1,
        )
        .all<ChangeRow>()
        .then((r) => r.results)
    : Promise.resolve([]);
  // 004 FR-352: circle settings an admin changed, keyed cs:<id>. They belong to no kind of
  // entry and no item, so they show only while neither filter is set.
  // NFR-703: asked only once a setting was ever changed, so a chart that never did pays nothing.
  const csKey = `('cs:' || s.id)`;
  const csWords = `'urine amounts'`;
  const settings: Promise<SettingRow[]> =
    !w && !filter.item && circle.urine_amounts
      ? db
          .prepare(
            `SELECT s.id, s.setting, s.was, s.now, s.changed_at AS at, m.name AS by_name
             FROM circle_setting_change s LEFT JOIN member m ON m.id = s.changed_by
             WHERE s.circle_id = ? AND (s.changed_at < ? OR (s.changed_at = ? AND ${csKey} < ?))${
               filter.who ? ' AND s.changed_by = ?' : ''
             }${like ? ` AND (${has('m.name')} OR instr(${csWords}, lower(?)) > 0)` : ''}
             ORDER BY s.changed_at DESC, ${csKey} DESC LIMIT ?`,
          )
          .bind(
            circle.id,
            c.at,
            c.at,
            c.key,
            ...(filter.who ? [filter.who] : []),
            ...(like ? [like, like] : []),
            limit + 1,
          )
          .all<SettingRow>()
          .then((r) => r.results)
      : Promise.resolve([]);
  const readings = bp || urine;
  const [items, given, undone, added, removed, eAdded, eRemoved, svRows, csRows] =
    await Promise.all([
      loadItems(db, circle.id),
      run<DoseRow>(
        doses,
        (x) => doseSql('r.recorded_at', 'r.recorded_by', 'dg', false, x),
        'r.recorded_by',
        'r.item_id',
        undefined,
        ['r.reason'],
      ),
      run<DoseRow>(
        doses,
        (x) => doseSql('r.undone_at', 'r.undone_by', 'du', true, x),
        'r.undone_by',
        'r.item_id',
        undefined,
        ['r.reason'],
      ),
      run<MeasureRow>(
        readings,
        (x) => measureSql('x.recorded_at', 'x.recorded_by', 'ma', false, x),
        'x.recorded_by',
        null,
        mKind,
        ['x.note'],
      ),
      run<MeasureRow>(
        readings,
        (x) => measureSql('x.removed_at', 'x.removed_by', 'mr', true, x),
        'x.removed_by',
        null,
        mKind,
        ['x.note'],
      ),
      run<EntryRow>(
        other,
        (x) => entrySql('e.recorded_at', 'e.recorded_by', 'ca', false, which + x),
        'e.recorded_by',
        'e.item_id',
        undefined,
        ['e.note'],
      ),
      run<EntryRow>(
        other,
        (x) => entrySql('e.removed_at', 'e.removed_by', 'cr', true, which + x),
        'e.removed_by',
        'e.item_id',
        undefined,
        ['e.note'],
      ),
      changes,
      settings,
    ]);
  const versionsOf = (id: string) => items.find((i) => i.id === id)?.versions ?? [];

  // Dose name and time as scheduled on its care day (as dayLog): one schedule pass per day shown.
  const doseRows = [...given, ...undone];
  const logged = new Set(doseRows.map((r) => `${r.item_id}|${Date.parse(r.scheduled_at)}`));
  const labels = new Map<string, { hhmm: string; name: (r: DoseRow) => string }>();
  for (const date of new Set(doseRows.map((r) => r.care_date))) {
    for (const item of items) {
      for (const d of dosesOn(item.versions, date, zone, (at) => logged.has(`${item.id}|${at}`))) {
        labels.set(`${item.id}|${d.at}`, {
          hhmm: d.hhmm,
          name: (r) => {
            const record = { givenAt: r.given_at, recordedAt: r.recorded_at };
            return shownVersion(item.versions, d, { date, zone }, record, 0).name; // 002 FR-109
          },
        });
      }
    }
  }

  const base = (r: Row, prefix: string) => ({
    at: r.at,
    by: r.by_name ?? '',
    // FR-705: done after its care day ended.
    late: careDate(r.at, zone) > r.care_date,
    date: r.care_date,
    key: `${prefix}:${r.id}`,
  });
  const labelOf = (r: DoseRow) => {
    const l = labels.get(`${r.item_id}|${Date.parse(r.scheduled_at)}`);
    return l
      ? { name: l.name(r), hhmm: l.hhmm }
      : {
          name: versionsOf(r.item_id).at(-1)?.name ?? 'Dose',
          hhmm: utcToLocal(r.scheduled_at, zone).hhmm,
        };
  };
  const doseLine = (r: DoseRow, action: 'given' | 'skipped' | 'undone', prefix: string) => ({
    kind: 'dose' as const,
    ...labelOf(r),
    ...(r.was_id && action === 'given'
      ? { action: 'retimed' as const, wasGivenAt: r.was_given_at }
      : { action }),
    givenAt: r.given_at,
    reason: r.reason,
    reading: r.systolic !== null ? reading(r) : r.entry_id ? entryText(r.e_value, r.e_unit) : null,
    ...base(r, prefix),
  });
  const entryValue = (
    itemId: string,
    value: number | null,
    unit: string | null,
    note: string | null,
    takenAt: string,
  ) =>
    entryLine(
      items.find((i) => i.id === itemId),
      { value, unit, note, taken_at: takenAt },
    );

  const lines: ActivityEntry[] = [
    ...given.map((r) => doseLine(r, r.status, 'dg')),
    ...undone.map((r) => doseLine(r, 'undone', 'du')),
    ...added.map((r) => ({
      kind: r.kind,
      value: measureValue(r.kind, r),
      takenAt: r.taken_at,
      action: addAction(r.replace_kind),
      ...(r.replace_kind === 'edit' && r.p_id
        ? {
            was: measureValue(r.kind, {
              systolic: r.p_systolic,
              diastolic: r.p_diastolic,
              pulse: r.p_pulse,
              volume_ml: r.p_volume_ml,
              note: r.p_note,
            }),
          }
        : {}),
      ...base(r, 'ma'),
    })),
    ...removed.map((r) => ({
      kind: r.kind,
      value: measureValue(r.kind, r),
      takenAt: r.taken_at,
      action: 'removed' as const,
      ...base(r, 'mr'),
    })),
    ...eAdded.map((r) => ({
      kind: 'custom' as const,
      value: entryValue(r.item_id, r.value, r.unit, r.note, r.taken_at),
      takenAt: r.taken_at,
      action: addAction(r.replace_kind),
      ...(r.replace_kind === 'edit' && r.p_id
        ? { was: entryValue(r.item_id, r.p_value, r.unit, r.p_note, r.p_taken_at ?? r.taken_at) }
        : {}),
      ...base(r, 'ca'),
    })),
    ...eRemoved.map((r) => ({
      kind: 'custom' as const,
      value: entryValue(r.item_id, r.value, r.unit, r.note, r.taken_at),
      takenAt: r.taken_at,
      action: 'removed' as const,
      ...base(r, 'cr'),
    })),
  ];
  for (const r of svRows) {
    const ch = toChange(r);
    lines.push({
      kind: 'schedule',
      at: r.at,
      by: ch.memberName,
      late: false,
      change: ch.change,
      itemName: ch.itemName,
      fields: ch.fields,
      date: careDate(r.at, zone),
      key: `sv:${r.item_id}_${String(r.version).padStart(6, '0')}`,
    });
  }
  for (const r of csRows) {
    lines.push({
      kind: 'setting',
      at: r.at,
      by: r.by_name ?? '',
      late: false,
      text: `Urine amounts changed from ${urineAmountsText(urineAmountsOf(r.was))} to ${urineAmountsText(urineAmountsOf(r.now))}`,
      date: careDate(r.at, zone),
      key: `cs:${r.id}`,
    });
  }
  // The SQL's order: time, then key, both descending (plain code-unit comparison, as SQLite).
  const cmp = (a: string, b: string) => (a === b ? 0 : a < b ? 1 : -1);
  lines.sort((a, b) => cmp(a.at, b.at) || cmp(a.key, b.key));
  const entries = lines.slice(0, limit);
  const more = lines.length > limit;
  return { entries, more, ...(more ? { next: activityCursor(entries.at(-1)!) } : {}) };
}
