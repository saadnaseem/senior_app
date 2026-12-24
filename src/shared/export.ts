// 011-export: the whole chart as a ZIP of CSV tables, built on the phone (D-021).
import type { AsNeededLimits } from './asNeeded';
import type { EmergencyInfo } from './emergency';
import { versionAt, dosesOn, shownVersion, type ItemKind, type ItemVersion } from './schedule';
import { OVERDUE_AFTER_MS, isHighAlert } from './today';
import { addDays, careDate, utcToLocal } from './tz';

export interface ExportVersion extends ItemVersion {
  savedAt: string | null;
  changedBy: string;
  /** FR-1011: null for an item with times or that is not a medicine; absent in older answers. */
  asNeeded?: AsNeededLimits | null;
}

export interface ExportBody {
  format: 1;
  recipientName: string;
  timeZone: string;
  startDate: string;
  generatedAt: string;
  generatedBy: string;
  /** 002 FR-136: 'exercise' for an Other item kept as Exercise. */
  items: { id: string; kind: ItemKind | 'exercise'; versions: ExportVersion[] }[];
  /** 015 FR-1509: every saved version of the emergency info, oldest first; absent before 015. */
  emergency?: { version: number; info: EmergencyInfo; savedAt: string; savedBy: string }[];
  doses: {
    itemId: string;
    scheduledAt: string;
    careDate: string;
    status: 'given' | 'skipped';
    reason: string | null;
    givenAt: string | null;
    by: string;
    recordedAt: string;
    undoneAt: string | null;
    undoneBy: string | null;
  }[];
  readings: {
    kind: 'bp' | 'urine';
    systolic: number | null;
    diastolic: number | null;
    pulse: number | null;
    volumeMl: number | null;
    /** 004 FR-320; absent in exports made before it. */
    note?: string | null;
    takenAt: string;
    careDate: string;
    by: string;
    recordedAt: string;
    removedAt: string | null;
    removedBy: string | null;
  }[];
  /** 012: entries for "Other" items (FR-1110) and as-needed doses (013 FR-1304). */
  entries: {
    itemId: string;
    value: number | null;
    unit: string | null;
    note: string | null;
    takenAt: string;
    careDate: string;
    by: string;
    recordedAt: string;
    removedAt: string | null;
    removedBy: string | null;
  }[];
}

/** FR-1010: the years to ask for, first to last. */
export function exportYears(startDate: string, today: string): number[] {
  const [first, last] = [Number(startDate.slice(0, 4)), Number(today.slice(0, 4))];
  return Array.from({ length: Math.max(1, last - first + 1) }, (_, i) => first + i);
}

/**
 * FR-1010: years fetched one at a time, joined into the whole chart, in the order the server gives
 * it. The schedule, the names and "made at" come from the last answer, which is the newest.
 */
export function mergeExports(years: ExportBody[]): ExportBody {
  const by =
    <T>(key: (x: T) => string) =>
    (a: T, b: T) =>
      key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0;
  return {
    ...years.at(-1)!,
    doses: years.flatMap((y) => y.doses).sort(by((d) => `${d.scheduledAt}|${d.recordedAt}`)),
    readings: years.flatMap((y) => y.readings).sort(by((m) => m.takenAt)),
    entries: years.flatMap((y) => y.entries).sort(by((e) => e.takenAt)),
  };
}

type Cell = string | number | null | undefined;

/** FR-1006: a text cell a spreadsheet would run as a formula gets a leading quote. */
function guard(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** FR-1005: RFC 4180, CRLF rows, a BOM so Excel reads UTF-8 names. */
export function csv(head: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v === null || v === undefined) return '';
    const s = typeof v === 'number' ? String(v) : guard(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const exportName = (body: ExportBody) =>
  `seniorApp-export-${careDate(body.generatedAt, body.timeZone)}`;

/** FR-1002 – FR-1005: every file in the ZIP, as text. */
export function exportFiles(body: ExportBody): { name: string; text: string }[] {
  const zone = body.timeZone;
  const now = Date.parse(body.generatedAt);
  const today = careDate(now, zone);
  const local = (iso: string | null) => (iso ? utcToLocal(iso, zone) : null);
  const stamp = (iso: string | null) => {
    const l = local(iso);
    return l ? `${l.date} ${l.hhmm}` : null;
  };
  const kindOf = new Map(body.items.map((i) => [i.id, i.kind]));
  const nameAt = (itemId: string, at: number) => {
    const versions = body.items.find((i) => i.id === itemId)?.versions ?? [];
    return versionAt(versions, at)?.name ?? versions.at(-1)?.name ?? '';
  };
  // FR-1011: an entry of a medicine is an as-needed dose.
  const asNeeded = (e: { itemId: string }) => kindOf.get(e.itemId) === 'medicine';
  const doseAt = (itemId: string, at: number) => {
    const versions = body.items.find((i) => i.id === itemId)?.versions ?? [];
    return (versionAt(versions, at) ?? versions.at(-1))?.doseText;
  };
  const liveEntries = body.entries.filter((e) => !e.removedAt);

  // doses.csv: every dose that came due, with its live record (008 FR-702 rule).
  const live = new Map(
    body.doses
      .filter((d) => !d.undoneAt)
      .map((d) => [`${d.itemId}|${Date.parse(d.scheduledAt)}`, d]),
  );
  const doseRows: Cell[][] = [];
  const day = new Map<string, { due: number; given: number; skipped: number; notMarked: number }>();
  for (let date = body.startDate; date <= today; date = addDays(date, 1)) {
    const tally = { due: 0, given: 0, skipped: 0, notMarked: 0 };
    day.set(date, tally);
    const due: { item: (typeof body.items)[number]; d: ReturnType<typeof dosesOn>[number] }[] = [];
    for (const item of body.items) {
      const recorded = (at: number) => live.has(`${item.id}|${at}`); // 002 FR-117
      for (const d of dosesOn(item.versions, date, zone, recorded)) due.push({ item, d });
    }
    due.sort((a, b) => a.d.at - b.d.at);
    for (const { item, d } of due) {
      const r = live.get(`${item.id}|${d.at}`);
      if (!r && d.at + OVERDUE_AFTER_MS > now) continue;
      tally.due++;
      if (r?.status === 'given') tally.given++;
      else if (r?.status === 'skipped') tally.skipped++;
      else tally.notMarked++;
      // 002 FR-109 (IMP-286): the name and dose text as the day's list shows them.
      const text = shownVersion(item.versions, d, { date, zone }, r ?? null, now);
      doseRows.push([
        date,
        d.hhmm,
        text.name,
        item.kind,
        text.doseText,
        r ? r.status : 'not marked',
        stamp(r?.givenAt ?? null),
        r?.reason,
        r?.by,
        stamp(r?.recordedAt ?? null),
        r ? (careDate(r.recordedAt, zone) > date ? 'yes' : 'no') : null,
        item.id,
        new Date(d.at).toISOString(),
        r?.givenAt,
        r?.recordedAt,
      ]);
    }
  }

  const liveReadings = body.readings.filter((m) => !m.removedAt);
  const bp = liveReadings.filter((m) => m.kind === 'bp');
  const urine = liveReadings.filter((m) => m.kind === 'urine');
  const urineDay = new Map<string, { ml: number; n: number }>();
  for (const u of urine) {
    const t = urineDay.get(u.careDate) ?? { ml: 0, n: 0 };
    t.ml += u.volumeMl ?? 0;
    t.n++;
    urineDay.set(u.careDate, t);
  }
  const bpDay = new Map<string, number>();
  for (const b of bp) bpDay.set(b.careDate, (bpDay.get(b.careDate) ?? 0) + 1);

  const audit = [
    ...body.doses.map((d) => {
      const l = local(d.scheduledAt)!;
      return {
        at: d.recordedAt,
        row: [
          'dose',
          d.itemId,
          nameAt(d.itemId, Date.parse(d.scheduledAt)),
          d.careDate,
          l.hhmm,
          d.status,
          d.reason,
          d.by,
          d.recordedAt,
          d.undoneAt ? 'undone' : 'live',
          d.undoneBy,
          d.undoneAt,
        ] as Cell[],
      };
    }),
    ...body.readings.map((m) => ({
      at: m.recordedAt,
      row: [
        m.kind === 'bp' ? 'blood pressure' : 'urine',
        null,
        null,
        m.careDate,
        local(m.takenAt)!.hhmm,
        m.kind === 'bp'
          ? `${m.systolic}/${m.diastolic}${m.pulse ? `, pulse ${m.pulse}` : ''}`
          : `${m.volumeMl} mL`,
        m.note ?? null,
        m.by,
        m.recordedAt,
        m.removedAt ? 'removed' : 'live',
        m.removedBy,
        m.removedAt,
      ] as Cell[],
    })),
    ...body.entries.map((e) => ({
      at: e.recordedAt,
      row: [
        asNeeded(e) ? 'as-needed dose' : 'other',
        e.itemId,
        nameAt(e.itemId, Date.parse(e.takenAt)),
        e.careDate,
        local(e.takenAt)!.hhmm,
        asNeeded(e)
          ? 'given'
          : e.value === null
            ? 'done'
            : `${e.value}${e.unit ? ` ${e.unit}` : ''}`,
        e.note,
        e.by,
        e.recordedAt,
        e.removedAt ? 'removed' : 'live',
        e.removedBy,
        e.removedAt,
      ] as Cell[],
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const readme = [
    `seniorApp export for ${body.recipientName}`,
    `Made ${stamp(body.generatedAt)} (${zone}) by ${body.generatedBy}. Covers ${body.startDate} to ${today}.`,
    '',
    'This file holds health information. Keep it private.',
    '',
    'All CSV files are UTF-8, comma separated, with a header row. They open in Excel, Numbers,',
    'Google Sheets, R (read.csv) and Python (pandas.read_csv). Dates and times are in',
    `${body.recipientName}'s time zone (${zone}); columns ending in _utc are the same moment in UTC (ISO 8601).`,
    "A text cell starting with = + - or @ has a leading ' so spreadsheets do not run it as a formula.",
    '',
    'doses.csv - every dose that came due. outcome is given, skipped or not marked. Doses today',
    '  that are not yet 30 minutes overdue are left out. added_later is yes when it was marked on a',
    '  later day. Undone marks are not here; see audit_log.csv.',
    'blood_pressure.csv - every reading (systolic/diastolic in mmHg, pulse per minute), with the note.',
    'urine.csv - every urine entry in mL, with the note.',
    'other.csv - every entry for items added as "Other": the value and the unit the family chose',
    '  (value is empty for a plain "done"), with the note. Scheduled ones also show in doses.csv.',
    'as_needed.csv - every dose given of a medicine that is given as needed, with the note. These',
    '  are not in doses.csv or in the daily counts.',
    'daily_summary.csv - one row per day: doses due, given, skipped, not marked; urine total and',
    '  entries; number of BP readings. The numbers match the app’s History screen.',
    'schedule.csv - every version of every care item: what changed, the times, when it took',
    '  effect and who changed it. A row with change = stop ends the item. as_needed is yes for a',
    '  medicine with no set times; min_hours_apart and max_per_day are its limits (empty = none).',
    'audit_log.csv - every dose, reading and Other entry ever saved, including undone and removed ones,',
    '  with who saved them and who undid or removed them.',
    'emergency.csv - the latest emergency info (allergies, conditions, contacts, notes) and who saved',
    '  it. Not there when none was ever saved.',
    'data.json - the same records, raw, for programs.',
    '',
  ].join('\r\n');

  return [
    {
      name: 'doses.csv',
      text: csv(
        [
          'date',
          'time',
          'item',
          'kind',
          'dose',
          'outcome',
          'given_at',
          'reason',
          'marked_by',
          'marked_at',
          'added_later',
          'item_id',
          'scheduled_at_utc',
          'given_at_utc',
          'marked_at_utc',
        ],
        doseRows,
      ),
    },
    {
      name: 'blood_pressure.csv',
      text: csv(
        ['date', 'time', 'systolic', 'diastolic', 'pulse', 'note', 'recorded_by', 'taken_at_utc'],
        bp.map((m) => [
          m.careDate,
          local(m.takenAt)!.hhmm,
          m.systolic,
          m.diastolic,
          m.pulse,
          m.note ?? null,
          m.by,
          m.takenAt,
        ]),
      ),
    },
    {
      name: 'urine.csv',
      text: csv(
        ['date', 'time', 'volume_ml', 'note', 'recorded_by', 'taken_at_utc'],
        urine.map((m) => [
          m.careDate,
          local(m.takenAt)!.hhmm,
          m.volumeMl,
          m.note ?? null,
          m.by,
          m.takenAt,
        ]),
      ),
    },
    {
      name: 'other.csv',
      text: csv(
        ['date', 'time', 'item', 'value', 'unit', 'note', 'recorded_by', 'item_id', 'taken_at_utc'],
        liveEntries
          .filter((e) => !asNeeded(e))
          .map((e) => [
            e.careDate,
            local(e.takenAt)!.hhmm,
            nameAt(e.itemId, Date.parse(e.takenAt)),
            e.value,
            e.unit,
            e.note,
            e.by,
            e.itemId,
            e.takenAt,
          ]),
      ),
    },
    {
      name: 'as_needed.csv',
      text: csv(
        ['date', 'time', 'item', 'dose', 'note', 'given_by', 'item_id', 'given_at_utc'],
        liveEntries
          .filter(asNeeded)
          .map((e) => [
            e.careDate,
            local(e.takenAt)!.hhmm,
            nameAt(e.itemId, Date.parse(e.takenAt)),
            doseAt(e.itemId, Date.parse(e.takenAt)),
            e.note,
            e.by,
            e.itemId,
            e.takenAt,
          ]),
      ),
    },
    {
      name: 'daily_summary.csv',
      text: csv(
        [
          'date',
          'doses_due',
          'doses_given',
          'doses_skipped',
          'doses_not_marked',
          'urine_total_ml',
          'urine_entries',
          'bp_readings',
        ],
        [...day].map(([date, t]) => [
          date,
          t.due,
          t.given,
          t.skipped,
          t.notMarked,
          urineDay.get(date)?.ml ?? 0,
          urineDay.get(date)?.n ?? 0,
          bpDay.get(date) ?? 0,
        ]),
      ),
    },
    {
      name: 'schedule.csv',
      text: csv(
        [
          'item_id',
          'kind',
          'version',
          'change',
          'name',
          'dose',
          'usual_by',
          'unit',
          'times',
          'effective_from',
          'changed_by',
          'effective_from_utc',
          'saved_at_utc',
          'high_alert', // 002 FR-147
          'as_needed', // FR-1011
          'min_hours_apart',
          'max_per_day',
        ],
        body.items.flatMap((i) =>
          i.versions.map((v) => [
            i.id,
            kindOf.get(i.id),
            v.version,
            v.change,
            v.name,
            v.doseText,
            v.usualBy,
            v.unit,
            v.times.join(' '),
            stamp(v.effectiveFrom),
            v.changedBy,
            v.effectiveFrom,
            v.savedAt,
            isHighAlert({ ...v, kind: i.kind }) ? 'yes' : 'no',
            v.asNeeded ? 'yes' : 'no',
            v.asNeeded?.gapHours,
            v.asNeeded?.maxPerDay,
          ]),
        ),
      ),
    },
    {
      name: 'audit_log.csv',
      text: csv(
        [
          'record',
          'item_id',
          'item',
          'date',
          'time',
          'value',
          'reason',
          'recorded_by',
          'recorded_at_utc',
          'status',
          'undone_or_removed_by',
          'undone_or_removed_at_utc',
        ],
        audit.map((a) => a.row),
      ),
    },
    // 015 FR-1509: the latest emergency info as field, value rows.
    ...(body.emergency?.length
      ? [{ name: 'emergency.csv', text: csv(['field', 'value'], emergencyRows(body.emergency)) }]
      : []),
    { name: 'data.json', text: JSON.stringify(body, null, 2) + '\n' },
    { name: 'README.txt', text: readme },
  ];
}

/** 015 FR-1509. */
function emergencyRows(versions: NonNullable<ExportBody['emergency']>): Cell[][] {
  const e = versions.at(-1)!;
  return [
    ['allergies', e.info.allergies],
    ['conditions', e.info.conditions],
    ['date_of_birth', e.info.dob],
    ['notes', e.info.notes],
    ...e.info.contacts.map((c, i) => [
      `contact_${i + 1}`,
      [c.name, c.role, c.phone].filter(Boolean).join(' · '),
    ]),
    ['saved_by', e.savedBy],
    ['saved_at_utc', e.savedAt],
  ];
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** NFR-1002: a standard ZIP with the stored method and UTF-8 names. `when` is local date + HH:MM. */
export function zip(
  files: { name: string; text: string }[],
  when: { date: string; hhmm: string },
): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const [y, mo, d] = when.date.split('-').map(Number) as [number, number, number];
  const [h, mi] = when.hhmm.split(':').map(Number) as [number, number];
  const dosTime = (h << 11) | (mi << 5);
  const dosDate = ((y - 1980) << 9) | (mo << 5) | d;
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The whole download: files inside one folder named like the ZIP. */
export function exportZip(body: ExportBody): { fileName: string; bytes: Uint8Array<ArrayBuffer> } {
  const base = exportName(body);
  const files = exportFiles(body).map((f) => ({ name: `${base}/${f.name}`, text: f.text }));
  return {
    fileName: `${base}.zip`,
    bytes: zip(files, utcToLocal(body.generatedAt, body.timeZone)),
  };
}
