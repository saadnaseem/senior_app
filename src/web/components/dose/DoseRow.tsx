import type { ReactNode } from 'react';
import { isolate } from '../../../shared/bidi';
import { careDate, formatHHMM, utcToLocal } from '../../../shared/tz';
import { isRinging, timingText, type Dose } from '../../../shared/today';
import { ReadingLines, TIME_COL } from '../../screens/Readings';
import { Button } from '../Button';
import { KindTag, kindEdge, kindShown } from '../KindTag';
import { AlertIcon, BellIcon, CheckIcon, ClockIcon, SkipIcon } from '../icons';

/** 003 FR-283: a dose's own card, with its kind's coloured edge. */
export function DoseCard({
  dose,
  tint,
  children,
}: {
  dose: Dose;
  tint: string;
  children: ReactNode;
}) {
  const kind = kindShown(dose.kind, dose.exercise);
  return (
    <li
      data-edge={kind}
      className={`entry rounded-xl border border-line shadow-sm px-3 py-3 ${kindEdge(kind)} ${tint}`}
    >
      {children}
    </li>
  );
}

/** FR-251, FR-283 (owner 2026-12-14): the card's colour says its state: red overdue, amber due now,
 * pale blue later, white once given or skipped. */
export function rowTint(state: Dose['state']): string {
  if (state === 'overdue') return 'bg-over-tint';
  if (state === 'due') return 'bg-due-tint';
  return state === 'later' ? 'bg-later-tint' : 'bg-surface';
}

/**
 * 003 FR-251 (improvements IMP-057): every state has its own icon and word, so the chips differ
 * without colour: check Given, bell Due now, warning Overdue, clock Later, crossed circle Skipped.
 */
export function Chip({ dose, past = false }: { dose: Dose; past?: boolean }) {
  switch (dose.state) {
    case 'given':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-done-tint px-2 font-bold text-done-text">
          {/* FR-262: a check or an Other item is done, not given. */}
          <CheckIcon /> {dose.kind === 'bp' || dose.kind === 'custom' ? 'Done' : 'Given'}
        </span>
      );
    case 'skipped':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-muted px-2 font-bold text-muted">
          <SkipIcon /> Skipped
        </span>
      );
    case 'overdue':
      return (
        // FR-251 (owner 2026-12-14): solid red, on a red-tinted row: the row is the alarm now.
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-over px-2 font-bold text-on-status">
          <AlertIcon /> {past ? 'Not marked' : 'Overdue'}
        </span>
      );
    case 'due':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-due-tint px-2 font-bold text-due-text">
          <BellIcon /> Due now
        </span>
      );
    default:
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-accent-text/40 px-2 font-bold text-accent-text">
          <ClockIcon /> Later
        </span>
      );
  }
}

/** FR-256 (IMP-253): neutral until the server answers: green is earned (DESIGN.md). */
function SavingChip() {
  return (
    <span
      role="status"
      className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-muted bg-surface px-2 font-bold text-muted"
    >
      <ClockIcon /> Saving…
    </span>
  );
}

export function DoseRow({
  dose,
  saving = false,
  zone,
  mine = null,
  busy,
  now,
  past,
  day,
  alarms = true,
  onSnooze,
  onEnd,
  onGiven,
  onReading,
  onSkip,
  onUndo,
  onChangeTime,
}: {
  dose: Dose;
  saving?: boolean;
  zone: string;
  mine?: { hhmm: string; dayShift: -1 | 0 | 1 } | null;
  busy: boolean;
  now: number;
  /** 003 FR-291: on a History day: no alarm controls, and no buttons on a view-only day. */
  past?: { date: string; editable: boolean };
  /** 003 FR-296: "yesterday" on last night's rows, so no two buttons sound the same. */
  day?: string;
  /** 005 FR-415: false while nobody would be alerted, so Snooze and End alarm are not offered. */
  alarms?: boolean;
  onSnooze?: () => void;
  onEnd?: () => void;
  onGiven: () => void;
  onReading: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onChangeTime: () => void;
}) {
  const r = dose.record;
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const label = `${isolate(dose.name)} ${formatHHMM(dose.hhmm)}${day ? `, ${day}` : ''}`;
  const ringing = !past && isRinging(dose, now);
  const snoozed =
    ringing && dose.snooze && Date.parse(dose.snooze.until) > now ? dose.snooze : null;
  const buttons = !past || (past.editable && (r || Date.parse(dose.at) <= now));
  return (
    <div>
      <div className="entry-main">
        <div className={`${TIME_COL} pt-0.5`}>
          <p className="font-mono text-title font-bold whitespace-nowrap tabular-nums">
            {formatHHMM(dose.hhmm)}
          </p>
          {mine && (
            // 003 FR-267: the body font, so "you 9:00 PM" fits on one line in the time column.
            <p className="text-muted tabular-nums">
              you {formatHHMM(mine.hhmm)}
              {mine.dayShift !== 0 && (
                <span className="block font-sans">
                  {mine.dayShift < 0 ? 'day before' : 'next day'}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="entry-text">
          {/* FR-257 (D-025, D-027): the kind icon stays on the name's first line. IMP-168: a word
              is never cut to make room for it; when the longest word and the icon do not fit on
              one line the icon goes under the name. */}
          <p className="flex flex-wrap items-start gap-x-2 gap-y-1">
            <span className="max-w-full flex-1 basis-0 text-title font-bold break-words">
              {dose.name}
            </span>
            <KindTag kind={dose.kind} exercise={dose.exercise} />
          </p>
          {dose.doseText && <p className="break-words text-muted">{dose.doseText}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {saving && !r ? <SavingChip /> : <Chip dose={dose} past={Boolean(past)} />}
            {r && (
              <span className="text-muted">
                {/* 001 FR-070: a right-to-left name keeps the time on its right. */}
                <bdi>{r.by}</bdi>
                {r.voice && ', by voice'} · {clock(r.givenAt ?? r.at)}
                {/* 003 FR-218 (audit 2026-12-10): given far from its time says so. */}
                {r.status === 'given' && timingText(dose.at, r.givenAt ?? r.at)}
              </span>
            )}
            {r && past && careDate(r.at, zone) > past.date && (
              <span className="font-bold text-muted">Added later</span>
            )}
          </p>
          {r && dose.movedTo && !past && (
            // 002 FR-139 (D-029): the moved time is this same dose, never a second one today.
            <p className="mt-1 text-muted" data-moved>
              {dose.movedTo.name !== dose.name
                ? `Now ${isolate(dose.movedTo.name)}, at`
                : 'Time changed to'}{' '}
              {formatHHMM(dose.movedTo.hhmm)} from today. This{' '}
              {r.status === 'skipped' ? 'skip' : 'dose'} counts for {formatHHMM(dose.movedTo.hhmm)}{' '}
              today.
            </p>
          )}
          {dose.movedFrom && (
            // 002 FR-139 (IMP-285): one dose, moved here while it was open.
            <p className="mt-1 text-muted" data-moved-from>
              Moved from {formatHHMM(dose.movedFrom.hhmm)}.
            </p>
          )}
          {snoozed && (
            <p className="mt-1 flex items-center gap-1.5 font-bold text-muted">
              <ClockIcon /> Snoozed by <bdi>{snoozed.by}</bdi> until {clock(snoozed.until)}
            </p>
          )}
          {ringing && dose.muted && (
            <p className="mt-1 font-bold text-muted">Alarm off on this phone</p>
          )}
          {r?.reason && <p className="mt-1 break-words text-muted">“{r.reason}”</p>}
          {r?.reading && (
            <div className="mt-1">
              <ReadingLines text={r.reading} />
            </div>
          )}
        </div>
      </div>
      {/* T13b (live QA 1, 3): the amber notes use the row's full width, like the buttons, so they
          are a line or two, not ten, and the Given below stays on the first screen. */}
      {!r && dose.undone && (
        // FR-258 (review finding 1): it was marked and undone; say so before anyone gives it. Who
        // did which is in the sheet that asks (IMP-274).
        // Daily review 2026-12-10 (003 FR-258): an amber box, so it cannot be read as a caption.
        <p
          className="mt-2 flex items-start gap-1.5 rounded-xl border-l-[6px] border-due bg-due-tint px-3 py-2.5 font-bold text-due-text"
          data-undone
        >
          <span className="mt-0.5 shrink-0">
            <AlertIcon />
          </span>
          <span>Marked, then undone at {clock(dose.undone.undoneAt)}. Check before giving.</span>
        </p>
      )}
      {!r && dose.alsoGiven && (
        // FR-260 (review finding 5): moved to a new time after it was already given today.
        <p
          className="mt-2 flex items-start gap-1.5 rounded-xl border-l-[6px] border-due bg-due-tint px-3 py-2.5 font-bold text-due-text"
          data-also-given
        >
          <span className="mt-0.5 shrink-0">
            <AlertIcon />
          </span>
          <span>
            Already given{past ? '' : ' today'} at{' '}
            {dose.alsoGiven.givenAt
              ? clock(dose.alsoGiven.givenAt)
              : formatHHMM(dose.alsoGiven.hhmm)}{' '}
            by <bdi>{dose.alsoGiven.by}</bdi> (the {formatHHMM(dose.alsoGiven.hhmm)} dose, before
            its time changed).
          </span>
        </p>
      )}
      {/* FR-264: the buttons use the row's full width, so Given, Skip, Snooze and End take two
          lines, not four. */}
      {saving || !buttons ? null : r ? (
        // Daily review 2026-12-10 (003 FR-271): Undo sits at the far end, away from Change time.
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-3">
          {r.status === 'given' && !r.reading && (
            <Button
              small
              variant="ghost"
              className="min-w-28"
              onClick={onChangeTime}
              disabled={busy}
              aria-label={`Change time for ${label}`}
            >
              Change time
            </Button>
          )}
          <Button
            small
            variant="ghost"
            className="ml-auto min-w-28"
            onClick={onUndo}
            pendingLabel={busy && 'Undoing…'}
            aria-label={`Undo ${label}`}
          >
            Undo
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-3">
          {dose.kind === 'bp' || (dose.kind === 'custom' && dose.unit) ? (
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onReading}
              disabled={busy}
              aria-label={
                dose.kind === 'bp' ? `Record reading: ${label}` : `Enter ${dose.unit}: ${label}`
              }
            >
              {dose.kind === 'bp' ? 'Record reading' : `Enter ${dose.unit}`}
            </Button>
          ) : dose.kind === 'custom' ? (
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onGiven}
              pendingLabel={busy && 'Saving…'}
              aria-label={`Done: ${label}`}
            >
              <CheckIcon />
              Done
            </Button>
          ) : (
            // 003 FR-265: a dose not due yet gets an outlined Given, so the solid button means "now".
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onGiven}
              pendingLabel={busy && 'Saving…'}
              aria-label={`Given: ${label}`}
            >
              <CheckIcon />
              Given
            </Button>
          )}
          <Button
            small
            className="min-w-28"
            variant="ghost"
            onClick={onSkip}
            disabled={busy}
            aria-label={`Skip ${label}`}
          >
            Skip
          </Button>
          {alarms && ringing && !snoozed && (
            <Button
              small
              className="min-w-28"
              variant="ghost"
              onClick={onSnooze}
              disabled={busy}
              aria-label={`Snooze ${label} for 10 minutes`}
            >
              Snooze 10 min
            </Button>
          )}
          {alarms && ringing && !dose.muted && (
            <Button
              small
              className="min-w-28"
              variant="ghost"
              onClick={onEnd}
              disabled={busy}
              aria-label={`End alarm on this phone: ${label}`}
            >
              End alarm
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
