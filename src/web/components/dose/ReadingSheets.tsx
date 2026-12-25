import type { Dose } from '../../../shared/today';
import { isolate } from '../../../shared/bidi';
import { formatHHMM } from '../../../shared/tz';
import { BpSheet, UrineSheet, ValueSheet } from '../../screens/Readings';

/** What a reading sheet is for: a new reading, or the one that completes `dose`. */
export type ReadingSheet =
  | { kind: 'bp'; dose?: Dose }
  | { kind: 'urine' }
  | {
      kind: 'value';
      item: {
        itemId: string;
        name: string;
        unit: string | null;
        range?: [number | null, number | null] | null;
      };
      dose?: Dose;
    };

/** The sheet that completes a dose with a reading: a BP check, or an Other item with a unit. */
export const readingFor = (d: Dose): ReadingSheet =>
  d.kind === 'custom'
    ? {
        kind: 'value',
        item: { itemId: d.itemId, name: d.name, unit: d.unit ?? null, range: d.range },
        dose: d,
      }
    : { kind: 'bp', dose: d };

/** The add sheets of Today and of a History day. Shows nothing for a sheet of another kind. */
export function ReadingSheets({
  sheet,
  zone,
  dateOf,
  now,
  urineAmounts,
  onClose,
  onSaved,
}: {
  sheet: ReadingSheet | { kind: string } | null;
  /** 004 FR-352: the family's quick urine amounts, from the screen's own data (live). */
  urineAmounts?: number[];
  zone: string;
  /** The care day of the reading: the dose's own, or the screen's. */
  dateOf: (dose?: Dose) => string;
  now: number;
  onClose: () => void;
  /** `day`: the care day it was saved on (004 FR-343); `what`: the value saved (FR-343). */
  onSaved: (day?: string, what?: string) => Promise<void>;
}) {
  const s = sheet as ReadingSheet | null;
  if (s?.kind === 'urine')
    return (
      <UrineSheet
        zone={zone}
        date={dateOf()}
        now={now}
        amounts={urineAmounts}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  if (s?.kind !== 'bp' && s?.kind !== 'value') return null;
  const { dose } = s;
  const shared = {
    zone,
    date: dateOf(dose),
    now,
    dose: dose && { itemId: dose.itemId, at: dose.at, hhmm: dose.hhmm },
    onClose,
    onSaved,
  };
  const title = dose && `${isolate(dose.name)} ${formatHHMM(dose.hhmm)}`;
  return s.kind === 'bp' ? (
    <BpSheet title={title ?? 'Add blood pressure'} {...shared} />
  ) : (
    <ValueSheet title={title ?? `Add ${s.item.name}`} item={s.item} {...shared} />
  );
}
