import type { Dose } from '../../../shared/today';
import { doseKey } from '../../../shared/today';
import { useSession } from '../../session';
import { SkipSheet, TimeSheet, UndoSheet } from './sheets';
import type { useDoseActions } from './useDoseActions';

/** Skip, Undo and "When was it given?" for one dose. */
export type DoseSheet = { kind: 'skip' | 'undo' | 'time'; dose: Dose };

/** Those three sheets, on Today and on a History day. Shows nothing for a sheet of another kind. */
export function DoseSheets({
  actions,
  sheet,
  zone,
  dateOf,
  now,
  past,
  onClose,
}: {
  actions: Pick<
    ReturnType<typeof useDoseActions>,
    'busy' | 'sheetError' | 'record' | 'undo' | 'changeTime'
  >;
  sheet: DoseSheet | { kind: string } | null;
  zone: string;
  /** The dose's own care day. */
  dateOf: (dose: Dose) => string;
  now: number;
  /** A History day: the time starts at the dose's own (008 FR-706). */
  past?: boolean;
  onClose: () => void;
}) {
  const { me } = useSession();
  if (!sheet || !['skip', 'undo', 'time'].includes(sheet.kind)) return null;
  const { kind, dose } = sheet as DoseSheet;
  const shared = {
    dose,
    pending: actions.busy.has(doseKey(dose)),
    onClose,
  };
  if (kind === 'skip')
    return (
      <SkipSheet
        {...shared}
        error={actions.sheetError}
        onSkip={(reason) => void actions.record(dose, 'skipped', { reason })}
      />
    );
  if (kind === 'undo')
    return (
      dose.record && (
        <UndoSheet
          {...shared}
          zone={zone}
          mine={dose.record.byId === me.member.id}
          error={actions.sheetError}
          onUndo={() => void actions.undo(dose)}
        />
      )
    );
  return (
    <TimeSheet
      {...shared}
      dad={me.circle.recipientName}
      past={past}
      zone={zone}
      date={dateOf(dose)}
      now={now}
      failed={actions.sheetError}
      onSave={(givenAt) =>
        void (dose.record
          ? actions.changeTime(dose, givenAt)
          : actions.record(dose, 'given', { givenAt }))
      }
    />
  );
}
