import { useRef, useState } from 'react';
import {
  REASON_MAX,
  canGiveAll,
  durationText,
  givenInstant,
  isHighAlert,
  markTiming,
  offerOnTime,
  quickReasons,
  type Dose,
} from '../../../shared/today';
import { isolate } from '../../../shared/bidi';
import { addDays, formatHHMM, utcToLocal } from '../../../shared/tz';
import { longDate } from '../../format';
import { useSession } from '../../session';
import { Button } from '../Button';
import { Field } from '../Field';
import { Message } from '../Message';
import { Sheet } from '../Sheet';

/**
 * 003 FR-218: a dose well early or late asks first. FR-258 / FR-260: so does one marked given and
 * undone, or already given today at its earlier time; the sheet says who and when. FR-262: a
 * reading for a check well before its time asks the same way (`reading`).
 */
export function ConfirmGivenSheet({
  dose,
  now,
  pending,
  reading = false,
  error,
  onClose,
  onGiven,
  onOnTime,
  onPickTime,
}: {
  dose: Dose;
  now: number;
  pending: boolean;
  reading?: boolean;
  /** FR-206: the save failed; said here, and the sheet stays. */
  error?: string | null;
  onClose: () => void;
  onGiven: () => void;
  /** 003 FR-275: record it at the dose's own time. */
  onOnTime?: () => void;
  onPickTime: () => void;
}) {
  const { me } = useSession();
  const zone = me.circle.timeZone;
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const t = markTiming(Date.parse(dose.at), now);
  const what = `${isolate(dose.name)} ${formatHHMM(dose.hhmm)}`;
  const early = t?.kind === 'early';
  const late = t?.kind === 'late' && !reading;
  const also = reading ? null : dose.alsoGiven;
  const undone = !reading && dose.undone?.status === 'given' ? dose.undone : null;
  const title = also
    ? `${dose.name} was already given today`
    : undone
      ? `${what} was marked given, then undone`
      : early
        ? `${what} is not due for ${durationText(t!.minutes)}`
        : `${what} was due ${durationText(t?.minutes ?? 0)} ago`;
  // FR-218 (IMP-266): marking any dose well early starts on Cancel, so a stray tap or Enter gives
  // nothing. FR-273 (IMP-136): a high-alert one also names its last dose.
  const cancelFirst = early && !reading;
  const careful = cancelFirst && isHighAlert(dose);
  const last = dose.lastGiven;
  const lastText = last
    ? `Last given by ${isolate(last.by)} at ${clock(last.at)}${
        utcToLocal(last.at, zone).date === utcToLocal(now, zone).date ? ' today' : ' yesterday'
      }.`
    : 'Not given today or yesterday.';
  const cancel = (
    <Button
      variant={cancelFirst ? 'primary' : 'ghost'}
      className={cancelFirst ? 'mt-6' : 'mt-3'}
      onClick={onClose}
      data-autofocus={cancelFirst || undefined}
    >
      Cancel
    </Button>
  );
  return (
    <Sheet title={title} onClose={onClose}>
      {also && (
        <p className="mt-2">
          <bdi>{also.by}</bdi> gave it at{' '}
          {also.givenAt ? clock(also.givenAt) : formatHHMM(also.hhmm)}, as the{' '}
          {formatHHMM(also.hhmm)} dose, before its time changed. Mark it given again only if{' '}
          {me.circle.recipientName} has really had a second dose.
        </p>
      )}
      {undone &&
        // T13b (live QA 9): names on a family are unique (001), so "you" is never someone else.
        (undone.by === me.member.name && undone.undoneBy === me.member.name ? (
          <p className="mt-2">
            You marked it given at {clock(undone.givenAt ?? undone.at)} and undid it at{' '}
            {clock(undone.undoneAt)}. Give it only if it was not given then.
          </p>
        ) : (
          <p className="mt-2">
            {undone.by === me.member.name ? 'You' : undone.by} marked it given at{' '}
            {clock(undone.givenAt ?? undone.at)}, and{' '}
            {undone.undoneBy === me.member.name ? 'you' : undone.undoneBy} undid it at{' '}
            {clock(undone.undoneAt)}. Check with them that it was not given before you give it.
          </p>
        ))}
      {(early || late) && (
        <p className="mt-2">
          {also || undone
            ? early
              ? `It is also not due for ${durationText(t!.minutes)}.`
              : `It was due ${durationText(t!.minutes)} ago; if it was given earlier, pick the time.`
            : early
              ? reading
                ? 'Check this is the right check before you record it now.'
                : 'Check this is the right dose before you mark it given now.'
              : 'If it was given earlier, pick the time it was given so the chart is right.'}
        </p>
      )}
      {careful && (
        <Message tone="warning">
          <p className="font-bold">{dose.name} is a high-alert medicine.</p>
          <p className="mt-1">{lastText}</p>
          {dose.doseText && <p className="mt-1">Dose: {dose.doseText}</p>}
        </Message>
      )}
      <SheetError text={error} />
      {cancelFirst && cancel}
      <Button
        variant={cancelFirst ? 'ghost' : 'primary'}
        className={cancelFirst ? 'mt-3' : 'mt-6'}
        onClick={onGiven}
        pendingLabel={pending && 'Saving…'}
      >
        {reading
          ? 'Yes, record it now'
          : also
            ? 'Yes, a second dose'
            : early || undone
              ? 'Yes, given now'
              : 'Given just now'}
      </Button>
      {late && onOnTime && (
        // 003 FR-275 (D-030): Now / On time / Pick a time.
        <Button variant="ghost" className="mt-3" onClick={onOnTime} disabled={pending}>
          Given on time ({formatHHMM(dose.hhmm)})
        </Button>
      )}
      {late && (
        <Button variant="ghost" className="mt-3" onClick={onPickTime}>
          Pick the time it was given
        </Button>
      )}
      {!cancelFirst && cancel}
    </Sheet>
  );
}

/**
 * 003 FR-276 (D-030): Give all for one time. Lists each dose that will be marked, and those to
 * mark one by one (insulin, readings, numbers, doses given before), so nothing is given blind.
 */
export function GiveAllSheet({
  doses,
  now,
  pending,
  error,
  onClose,
  onGive,
}: {
  doses: Dose[];
  now: number;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onGive: (onTime: boolean) => void;
}) {
  const all = doses.filter(canGiveAll);
  const apart = doses.filter((d) => !d.record && !canGiveAll(d));
  const time = formatHHMM(all[0]?.hhmm ?? doses[0]!.hhmm);
  const late = offerOnTime(doses[0]!.at, new Date(now).toISOString());
  return (
    <Sheet title={`Give all ${time}?`} onClose={onClose}>
      <p className="mt-2">Each one is marked given now, with its own Undo.</p>
      {/* IMP-195: rows with hairlines; a card is for an entry on a list (DESIGN.md Layout). */}
      <ul className="mt-3 border-t border-line" aria-label={`Doses at ${time}`}>
        {all.map((d) => (
          <li key={d.itemId} className="border-b border-line py-3">
            <span className="font-bold">{d.name}</span>
            {d.doseText && <span className="block text-muted">{d.doseText}</span>}
          </li>
        ))}
      </ul>
      {apart.length > 0 && (
        <>
          <p className="mt-4 font-bold">Mark these one by one</p>
          <ul className="mt-1 list-disc pl-6">
            {apart.map((d) => (
              <li key={d.itemId}>{d.name}</li>
            ))}
          </ul>
        </>
      )}
      <SheetError text={error} />
      <Button className="mt-6" onClick={() => onGive(false)} pendingLabel={pending && 'Saving…'}>
        Yes, all given now
      </Button>
      {late && (
        <Button variant="ghost" className="mt-3" disabled={pending} onClick={() => onGive(true)}>
          All given on time ({time})
        </Button>
      )}
      <Button variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/**
 * FR-258 (review finding 1): undoing someone else's entry, or one older than 5 minutes, names
 * who and when and asks first, because the dose opens again for everyone.
 */
export function UndoSheet({
  dose,
  zone,
  mine,
  pending,
  error,
  onClose,
  onUndo,
}: {
  dose: Dose;
  zone: string;
  mine: boolean;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onUndo: () => void;
}) {
  const r = dose.record!;
  const what = `${isolate(dose.name)} ${formatHHMM(dose.hhmm)}`;
  const when = formatHHMM(utcToLocal(r.givenAt ?? r.at, zone).hhmm);
  const marked =
    r.status === 'skipped'
      ? 'skipped'
      : dose.kind === 'bp' || dose.kind === 'custom'
        ? 'done'
        : 'given';
  return (
    <Sheet title={mine ? `Undo ${what}?` : `Undo ${isolate(r.by)}'s entry?`} onClose={onClose}>
      <p className="mt-2">
        {mine ? 'You' : <bdi>{r.by}</bdi>} marked {what} {marked} at {when}. Undoing opens it again
        for everyone, and its alerts start again if it is late.
        {r.reading ? ' Its reading is removed too.' : ''}
      </p>
      <SheetError text={error} />
      <Button
        variant="danger"
        className="mt-6"
        onClick={onUndo}
        pendingLabel={pending && 'Undoing…'}
      >
        Yes, undo it
      </Button>
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-206 (IMP-258): why the save failed, in the sheet it came from. */
function SheetError({ text }: { text?: string | null }) {
  return text ? (
    <Message tone="error" reveal>
      {text}
    </Message>
  ) : null;
}

export function SkipSheet({
  dose,
  pending,
  error,
  onClose,
  onSkip,
}: {
  dose: Dose;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onSkip: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const { me } = useSession();
  return (
    <Sheet title={`Skip ${isolate(dose.name)} ${formatHHMM(dose.hhmm)}?`} onClose={onClose}>
      <p className="mt-2 text-muted">It will show as not given, with your name and the reason.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {quickReasons(me.circle.recipientName).map((q) => (
          <Button
            key={q}
            small
            variant="ghost"
            onClick={() => setReason(q)}
            aria-pressed={reason === q}
          >
            {q}
          </Button>
        ))}
      </div>
      <Field
        label="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        limit={REASON_MAX}
      />
      {/* FR-204 (IMP-128): a skip always says why. */}
      {!reason.trim() && (
        <p className="mt-2 text-muted" data-skip-hint>
          Pick or type a reason to skip.
        </p>
      )}
      <SheetError text={error} />
      <Button
        className="mt-6"
        disabled={!reason.trim()}
        onClick={() => onSkip(reason.trim())}
        pendingLabel={pending && 'Saving…'}
      >
        Skip this dose
      </Button>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/**
 * 003 FR-211, FR-216: pick the time a dose was given. FR-284, FR-285 (IMP-252): the day that time
 * falls on is worked out by the rule the server uses, and named before it is saved.
 */
export function TimeSheet({
  dad,
  past = false,
  dose,
  zone,
  date,
  now,
  pending,
  failed,
  onClose,
  onSave,
}: {
  dad: string;
  dose: Dose;
  zone: string;
  /** The dose's own care day. */
  date: string;
  now: number;
  pending: boolean;
  onClose: () => void;
  onSave: (iso: string) => void;
  /** FR-206: the save failed; said here, and the picked time stays. */
  failed?: string | null;
  /** A History day (008): starts at the dose's own time; Today starts at now. */
  past?: boolean;
}) {
  const current = dose.record?.givenAt ?? (past ? dose.at : new Date(now).toISOString());
  const [hhmm, setHhmm] = useState(utcToLocal(current, zone).hhmm);
  // FR-289: what is wrong with the time itself, tied to its field.
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const picked = hhmm ? givenInstant(dose, date, hhmm, zone, now) : { error: 'Pick a time.' };
  return (
    <Sheet title={`When was ${dose.name} given?`} onClose={onClose}>
      <p id="given-day" className="mt-2 text-muted" aria-live="polite">
        {dad}'s time
        {picked.at !== undefined && `, ${dayWords(picked.date, utcToLocal(now, zone).date)}`}.
        {picked.at !== undefined && picked.date !== date && (
          <span className="block font-bold text-ink">
            {picked.date > date
              ? 'This is after midnight, the day after the dose.'
              : 'This is the evening before the dose.'}
          </span>
        )}
      </p>
      <label className="mt-5 block font-bold" htmlFor="given-at">
        Given at
      </label>
      <input
        id="given-at"
        type="time"
        value={hhmm}
        onChange={(e) => {
          setHhmm(e.target.value);
          setError(null); // FR-219
        }}
        ref={input}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'given-error given-day' : 'given-day'}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
      />
      {error && (
        <Message tone="error" id="given-error">
          {error}
        </Message>
      )}
      {!error && <SheetError text={failed} />}
      <Button
        className="mt-6"
        pendingLabel={pending && 'Saving…'}
        onClick={() => {
          if (picked.at !== undefined) return onSave(picked.at);
          setError(picked.error);
          input.current?.focus(); // FR-250
        }}
      >
        Save time
      </Button>
      {Date.parse(dose.at) <= now && dose.record?.givenAt !== dose.at && (
        // 003 FR-275 (D-030): one tap for "it was given at its time".
        <Button variant="ghost" className="mt-4" disabled={pending} onClick={() => onSave(dose.at)}>
          On time ({formatHHMM(dose.hhmm)})
        </Button>
      )}
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-285: "today, Wednesday, December 23", "yesterday, …", or the date alone. */
function dayWords(day: string, today: string): string {
  const near = day === today ? 'today, ' : day === addDays(today, -1) ? 'yesterday, ' : '';
  return near + longDate(day);
}
