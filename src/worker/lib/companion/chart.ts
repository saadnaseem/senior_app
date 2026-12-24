// 019 FR-1920, FR-1921: what Companion may read, in words ready to be said. Read only. Never a PIN,
// link, session or phone number.
import { doseWords, sayNumber } from '../../../shared/companion';
import type { EmergencyInfo } from '../../../shared/emergency';
import { entryText, formatMl, reading } from '../../../shared/measurements';
import { versionAt } from '../../../shared/schedule';
import { addDays, careDate, formatHHMM, utcToLocal } from '../../../shared/tz';
import type { CircleRow } from '../db';
import { dosesFor, loadItems } from '../today';

export async function chartTool(
  db: D1Database,
  circle: CircleRow,
  name: string,
  t: number,
): Promise<{ data: unknown; lines: string[] }> {
  const zone = circle.time_zone;
  const clock = (at: string | number) => formatHHMM(utcToLocal(at, zone).hhmm);
  const day = (at: number) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, dateStyle: 'full' }).format(at);
  const today = careDate(t, zone);
  switch (name) {
    case 'clock': // FR-1913
      return { data: { day: day(t), time: clock(t) }, lines: [] };
    case 'today': {
      const doses = await dosesFor(db, circle, today, t);
      const list = doses.map((d) => ({
        name: d.name,
        dose: d.doseText ?? undefined,
        time: formatHHMM(d.hhmm),
        state: doseWords(
          d.state,
          d.record?.by ?? null,
          d.record ? clock(d.record.givenAt ?? d.record.at) : null,
        ),
        reading: d.record?.reading ?? undefined,
      }));
      return {
        data: {
          time_now: clock(t),
          list,
          note: list.length ? undefined : 'Nothing is on the schedule for today.',
        },
        lines: list.map((d) => `${d.time} ${d.name}: ${d.state}`),
      };
    }
    case 'schedule': {
      const items = await loadItems(db, circle.id);
      const list = items.flatMap((i) => {
        const v = versionAt(i.versions, t);
        if (!v) return [];
        const times = v.times.length ? v.times.map(formatHHMM).join(', ') : 'only when needed';
        return [{ name: v.name, dose: v.doseText ?? undefined, times }];
      });
      return {
        data: { list },
        lines: list.map((i) => [i.name, i.dose, i.times].filter(Boolean).join(', ')),
      };
    }
    case 'readings': {
      const from = addDays(today, -6);
      const [m, e] = await Promise.all([
        db
          .prepare(
            `SELECT kind, systolic, diastolic, pulse, volume_ml, taken_at FROM measurement
             WHERE circle_id = ? AND care_date >= ? AND removed_at IS NULL
             ORDER BY taken_at DESC LIMIT 40`,
          )
          .bind(circle.id, from)
          .all<{
            kind: string;
            systolic: number | null;
            diastolic: number | null;
            pulse: number | null;
            volume_ml: number | null;
            taken_at: string;
          }>(),
        db
          .prepare(
            `SELECT item_id, value, unit, taken_at FROM custom_entry
             WHERE circle_id = ? AND care_date >= ? AND removed_at IS NULL
             ORDER BY taken_at DESC LIMIT 40`,
          )
          .bind(circle.id, from)
          .all<{ item_id: string; value: number | null; unit: string | null; taken_at: string }>(),
      ]);
      const names = new Map(
        (e.results.length ? await loadItems(db, circle.id) : []).map((i) => [
          i.id,
          i.versions.at(-1)?.name ?? 'Reading',
        ]),
      );
      const say = (n: number | null) => (n === null ? undefined : (sayNumber(n) ?? undefined));
      const list = [
        ...m.results.map((r) => ({
          at: r.taken_at,
          what: r.kind === 'bp' ? 'Blood pressure' : 'Urine',
          value: r.kind === 'bp' ? reading(r) : formatMl(r.volume_ml ?? 0),
          say:
            r.kind === 'bp'
              ? `${sayNumber(r.systolic!)} over ${sayNumber(r.diastolic!)}`
              : say(r.volume_ml),
        })),
        ...e.results.map((r) => ({
          at: r.taken_at,
          what: names.get(r.item_id) ?? 'Reading',
          value: entryText(r.value, r.unit),
          say: say(r.value),
        })),
      ].sort((a, b) => (a.at < b.at ? 1 : -1));
      const shown = list.map(({ at, ...r }) => ({
        when: `${day(Date.parse(at))}, ${clock(at)}`,
        ...r,
      }));
      return {
        data: {
          today: day(t),
          newest_first: shown,
          note: list.length ? undefined : 'No readings in the last 7 days.',
        },
        lines: shown.slice(0, 5).map((r) => `${r.what} ${r.value}: ${r.when}`),
      };
    }
    case 'emergency_info': {
      const row = await db
        .prepare(
          'SELECT data FROM emergency_info WHERE circle_id = ? ORDER BY version DESC LIMIT 1',
        )
        .bind(circle.id)
        .first<{ data: string }>();
      if (!row) return { data: { note: 'Nothing has been filled in yet.' }, lines: [] };
      const i = JSON.parse(row.data) as EmergencyInfo;
      const said = (s: string) => s || 'not filled in';
      return {
        data: {
          allergies: said(i.allergies),
          conditions: said(i.conditions),
          notes: said(i.notes),
          date_of_birth: said(i.dob),
          doctors_and_contacts: i.contacts.map(({ name, role }) => ({ name, role })),
        },
        lines: [`Allergies: ${said(i.allergies)}`, `Conditions: ${said(i.conditions)}`],
      };
    }
    default:
      return { data: { error: 'There is no such tool.' }, lines: [] };
  }
}
