import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  MAX_SECONDS,
  MAX_TEXT,
  draftName,
  draftProblem,
  draftTitle,
  draftUnusual,
  draftValue,
  type Draft,
  type SpeechRead,
} from '../../shared/speech';
import {
  doseLabel,
  doseProblem,
  oneConfirm,
  withTime,
  type DoseDraft,
} from '../../shared/speechDoses';
import { bpLimitText, overBpLimit } from '../../shared/measurements';
import { givenAtProblem } from '../../shared/today';
import { addDays, careDate, formatHHMM, localToUtc, utcToLocal } from '../../shared/tz';
import type { AlertSettings } from '../../shared/types';
import { ApiFailure, api, messageOf, shown } from '../api';
import { longDate } from '../format';
import { canRecord, record, toBase64, type Recorded, type Recorder } from '../recorder';
import { useSession } from '../session';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Sheet } from '../components/Sheet';
import { MicIcon } from '../components/icons';

/** FR-1702: which company this phone was told about. A new one is told again. */
const TOLD_KEY = 'cc-speak-told';
const told = (company: string) => {
  try {
    return localStorage.getItem(TOLD_KEY) === company;
  } catch {
    return false;
  }
};
const remember = (company: string) => {
  try {
    localStorage.setItem(TOLD_KEY, company);
  } catch {
    /* asked again next time */
  }
};

type Step =
  | { at: 'intro' }
  | { at: 'starting' }
  | { at: 'listening' }
  | { at: 'cut'; recorded: Recorded }
  | { at: 'reading' }
  | { at: 'typing'; why?: string }
  | { at: 'failed'; why: string; retry?: Recorded }
  | { at: 'check'; read: SpeechRead };

/** Under this a recording is a stray double tap, not speech (khanaApp). */
const MIN_SECONDS = 1;

const micProblem = (err: unknown): string => {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'This phone did not let the app use the microphone. To allow it, open the phone’s settings for this website or app and turn on Microphone. You can type it instead.';
  if (name === 'NotFoundError') return 'No microphone was found. You can type it instead.';
  return 'The microphone could not start. Another app may be using it. You can type it instead.';
};

/** 017: say what happened, check it, save it. Nothing is saved before Save (FR-1731). */
export function SpeakSheet({
  zone,
  now,
  onClose,
  onSaved,
}: {
  zone: string;
  now: number;
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const { me } = useSession();
  const company = me.circle.speech.company ?? '';
  const [step, setStep] = useState<Step>(() =>
    !canRecord()
      ? { at: 'typing', why: 'This phone’s browser cannot record. Type it instead.' }
      : told(company)
        ? { at: 'starting' }
        : { at: 'intro' },
  );
  const recorder = useRef<Recorder | null>(null);
  const open = useRef(true);

  const read = async (body: object, retry?: Recorded) => {
    setStep({ at: 'reading' });
    try {
      const answer = await api<SpeechRead>('POST', '/api/speech/read', body);
      if (open.current) setStep({ at: 'check', read: answer });
    } catch (err) {
      if (open.current) setStep({ at: 'failed', why: messageOf(err), retry });
    }
  };
  const use = async (r: Recorded) => {
    recorder.current = null;
    if (!open.current) return;
    if (r.seconds < MIN_SECONDS || r.audio.size === 0)
      return setStep({
        at: 'failed',
        why: 'That was too short to hear. Tap Speak, talk, then tap Stop.',
      });
    setStep({ at: 'reading' });
    const audio = await toBase64(r.audio).catch(() => '');
    if (!open.current) return;
    if (!audio)
      return setStep({ at: 'failed', why: 'The recording could not be read. Try again.' });
    await read({ audio, type: r.audio.type }, r);
  };
  const start = async () => {
    // FR-1714: said before anyone talks, not after.
    if (!navigator.onLine)
      return setStep({
        at: 'failed',
        why: 'This phone has no internet, and Speak needs it. Try again when it is back.',
      });
    setStep({ at: 'starting' });
    try {
      const r = await record((ended) => {
        recorder.current = null;
        if (ended.cut) setStep({ at: 'cut', recorded: ended });
        else void use(ended);
      });
      if (!open.current) return r.cancel();
      recorder.current = r;
      setStep({ at: 'listening' });
    } catch (err) {
      if (open.current) setStep({ at: 'typing', why: micProblem(err) });
    }
  };

  useEffect(() => {
    open.current = true;
    // Speak was the tap: a phone that has already been told starts listening at once.
    if (step.at === 'starting') void start();
    return () => {
      open.current = false;
      recorder.current?.cancel();
      recorder.current = null;
    };
  }, []);

  // Its own key: without it the Cancel of "Wait…" becomes the Stop of "Listening…" on the page, and a
  // tap that began on Cancel stops the recording instead.
  const cancel = (
    <Button key="cancel" variant="ghost" className="mt-4" onClick={onClose}>
      Cancel
    </Button>
  );
  const typeIt = (
    <Button variant="ghost" className="mt-4" onClick={() => setStep({ at: 'typing' })}>
      Type it instead
    </Button>
  );

  if (step.at === 'intro')
    return (
      <Sheet title="Speak a reading" onClose={onClose}>
        <p className="mt-3">
          Say what you measured, like “Urine 200 mL” or “Blood pressure 130 over 85”. You check it
          before anything is saved.
        </p>
        <p className="mt-3">
          Your recording is sent to {company} to be turned into text. This app does not keep the
          recording.
        </p>
        <p className="mt-3">Your phone will ask to use the microphone. Tap Allow.</p>
        <Button
          className="mt-6"
          onClick={() => {
            remember(company);
            void start();
          }}
        >
          <MicIcon />
          Start
        </Button>
        {typeIt}
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Not now
        </Button>
      </Sheet>
    );

  if (step.at === 'starting')
    return (
      <Sheet title="Wait…" onClose={onClose}>
        <p className="mt-3" role="status">
          Starting the microphone. If your phone asks, tap Allow.
        </p>
        {cancel}
      </Sheet>
    );

  if (step.at === 'listening')
    return (
      <Sheet title="Listening… speak now" onClose={onClose}>
        <Listening recorder={recorder} />
        <Button
          className="mt-5 min-h-[88px]"
          onClick={() => {
            const r = recorder.current;
            if (r) void r.stop().then(use);
          }}
        >
          Stop
        </Button>
        {cancel}
      </Sheet>
    );

  if (step.at === 'cut')
    return (
      <Sheet title="The recording was cut off" onClose={onClose}>
        <p className="mt-3">
          Your phone stopped it after {Math.round(step.recorded.seconds)} seconds.
        </p>
        <Button className="mt-6" onClick={() => void use(step.recorded)}>
          Use what was recorded
        </Button>
        <Button variant="ghost" className="mt-4" onClick={() => void start()}>
          Speak again
        </Button>
        {cancel}
      </Sheet>
    );

  if (step.at === 'reading')
    return (
      <Sheet title="Working it out…" onClose={onClose}>
        <p className="mt-3" role="status">
          This takes a few seconds. Nothing is saved yet.
        </p>
        {cancel}
      </Sheet>
    );

  if (step.at === 'failed')
    return (
      <Sheet title="Not saved" onClose={onClose}>
        <Message tone="error">{step.why}</Message>
        {step.retry && (
          <Button className="mt-6" onClick={() => void use(step.retry!)}>
            Try again
          </Button>
        )}
        {canRecord() && (
          <Button
            variant={step.retry ? 'ghost' : 'primary'}
            className="mt-4"
            onClick={() => void start()}
          >
            <MicIcon />
            Speak again
          </Button>
        )}
        {typeIt}
        {cancel}
      </Sheet>
    );

  if (step.at === 'typing')
    return <Typing why={step.why} onRead={(text) => void read({ text })} onClose={onClose} />;

  return (
    <Check
      read={step.read}
      zone={zone}
      now={now}
      onAgain={canRecord() ? () => void start() : null}
      onType={() => setStep({ at: 'typing' })}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}

/** FR-1711: the seconds and a bar that moves with the voice. */
function Listening({ recorder }: { recorder: { current: Recorder | null } }) {
  const [now, setNow] = useState({ seconds: 0, level: 0 });
  useEffect(() => {
    const t = setInterval(() => {
      const r = recorder.current;
      if (r) setNow({ seconds: Math.floor(r.seconds()), level: r.level() });
    }, 100);
    return () => clearInterval(t);
  }, [recorder]);
  const left = MAX_SECONDS - now.seconds;
  return (
    <>
      <p className="mt-3">Say things like:</p>
      <p className="font-bold">“Urine 200 mL”</p>
      <p className="font-bold">“Blood pressure 130 over 85”</p>
      <p className="font-bold">“Insulin was given”</p>
      <div className="mt-5 flex items-center gap-3" aria-hidden="true">
        <MicIcon />
        <svg className="h-4 min-w-0 flex-1" preserveAspectRatio="none" viewBox="0 0 100 10">
          <rect width="100" height="10" rx="2" className="fill-line" />
          <rect width={Math.max(2, now.level * 100)} height="10" rx="2" className="fill-accent" />
        </svg>
        <span className="tabular-nums">0:{String(now.seconds).padStart(2, '0')}</span>
      </div>
      <p className="mt-2 min-h-7 text-muted" role="status">
        {left <= 10 ? 'Stops in 10 seconds.' : ''}
      </p>
    </>
  );
}

/** FR-1716: the same reading of words, with no recording. */
function Typing({
  why,
  onRead,
  onClose,
}: {
  why?: string;
  onRead: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title="Type it" onClose={onClose}>
      {why && <Message>{why}</Message>}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onRead(text.trim());
          else setError('Type what to log.');
        }}
      >
        <Field
          label="What should I log?"
          hint="Like “urine 200 ml, insulin was given”."
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_TEXT}
          error={error}
        />
        <Button type="submit" className="mt-6">
          Next: check it
        </Button>
      </form>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

const timeText = (at: string | null, zone: string, now: number) => {
  if (!at) return 'Pick the time';
  const l = utcToLocal(at, zone);
  const today = careDate(now, zone);
  const day =
    l.date === today ? 'today' : l.date === addDays(today, -1) ? 'yesterday' : longDate(l.date);
  return `${formatHHMM(l.hhmm)}, ${day}`;
};

/** FR-1730 to FR-1734: one card per reading, then one Save. */
function Check({
  read,
  zone,
  now,
  onAgain,
  onType,
  onClose,
  onSaved,
}: {
  read: SpeechRead;
  zone: string;
  now: number;
  onAgain: (() => void) | null;
  onType: () => void;
  onClose: () => void;
  onSaved: (text: string) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState(read.drafts);
  const [doses, setDoses] = useState(read.doses ?? []);
  const [already, setAlready] = useState(read.already ?? []);
  const [picking, setPicking] = useState<number | 'all' | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // FR-1733: one id for this check screen, so a Save sent twice is saved once. A changed card is
  // a different Save only if the first one never arrived, which the same id also gets right.
  const [requestId] = useState(() => crypto.randomUUID());
  const limit = shown<AlertSettings>('/api/alerts/settings')?.data.bpLimit ?? null;
  const problems = drafts.map(draftProblem);
  const setDose = (i: number, d: DoseDraft | null) => {
    setError(null);
    setDoses(doses.flatMap((x, k) => (k !== i ? [x] : d ? [d] : [])));
  };
  const again = (
    <>
      {onAgain && (
        <Button variant="ghost" className="mt-4" onClick={onAgain}>
          <MicIcon />
          Speak again
        </Button>
      )}
      <Button variant="ghost" className="mt-4" onClick={onType}>
        Type it instead
      </Button>
    </>
  );

  if (editing !== null && drafts[editing])
    return (
      <EditDraft
        draft={drafts[editing]}
        zone={zone}
        now={now}
        onClose={() => setEditing(null)}
        onDone={(d) => {
          setDrafts(drafts.map((x, i) => (i === editing ? d : x)));
          setEditing(null);
        }}
      />
    );

  const picked = picking === 'all' ? doses : doses.filter((_, i) => i === picking);
  if (picked.length)
    return (
      <PickGiven
        doses={picked}
        zone={zone}
        now={now}
        onClose={() => setPicking(null)}
        onDone={(takenAt) => {
          setError(null);
          setDoses(doses.map((d) => (picked.includes(d) ? withTime(d, takenAt, now) : d)));
          setPicking(null);
        }}
      />
    );

  const save = async (doses: DoseDraft[]) => {
    setError(null);
    const bad = problems.findIndex(Boolean);
    if (bad >= 0) return setEditing(bad);
    if (doses.some(doseProblem)) return setError('Answer what is asked above, or remove it.');
    setSaving(true);
    try {
      await api('POST', '/api/speech/save', {
        requestId,
        entries: [
          ...drafts.map((d) =>
            d.kind === 'urine'
              ? { kind: d.kind, volumeMl: d.volumeMl, takenAt: d.takenAt }
              : d.kind === 'bp'
                ? {
                    kind: d.kind,
                    systolic: d.systolic,
                    diastolic: d.diastolic,
                    pulse: d.pulse,
                    takenAt: d.takenAt,
                    ...tick(d),
                  }
                : {
                    kind: d.kind,
                    itemId: d.itemId,
                    value: d.value,
                    unit: d.unit ?? null,
                    takenAt: d.takenAt,
                    ...tick(d),
                  },
          ),
          ...doses.map(({ action, itemId, at, takenAt, recordId, confirmed }) => ({
            kind: 'dose',
            action,
            itemId,
            at,
            takenAt,
            recordId,
            confirmed,
          })),
        ],
      });
      await onSaved(savedText(drafts, doses, zone, now));
    } catch (err) {
      // FR-1736: the item had another unit on that day. The card shows it, and waits.
      const i = err instanceof ApiFailure && err.code === 'unit_changed' ? err.data.index : null;
      if (err instanceof ApiFailure && typeof i === 'number' && drafts[i]) {
        const unit = (err.data.unit as string | null | undefined) ?? null;
        const day = longDate(careDate(drafts[i].takenAt!, zone));
        const next: Draft = {
          ...drafts[i],
          unit,
          range: err.data.range as Draft['range'],
          value: unit ? drafts[i].value : null,
          ask: [
            unit
              ? `${draftName(drafts[i])} was in ${unit} on ${day}. Check the number, then save.`
              : `${draftName(drafts[i])} had no number on ${day}. Save it as done, or pick another day.`,
          ],
        };
        delete next.same;
        setDrafts(drafts.map((d, k) => (k === i ? next : d)));
        setEditing(i);
      } else {
        // FR-1743: marked by someone else since. Its card goes; the rest wait for another Save.
        const k = err instanceof ApiFailure ? Number(err.data.index) - drafts.length : NaN;
        const gone = err instanceof ApiFailure && /^(dose_taken|record_gone)$/.test(err.code);
        if (err instanceof ApiFailure && err.code === 'as_needed_check' && doses[k])
          // FR-1742: too soon, or given on another phone since. Asked on its card.
          setDose(k, { ...doses[k], check: messageOf(err), checkId: String(err.data.checkId) });
        else if (gone && doses[k]) {
          setAlready([...already, `${doseLabel(doses[k], zone, now)}: ${messageOf(err)}`]);
          setDose(k, null);
        } else if (gone && drafts[k + drafts.length]?.dose) {
          setDrafts(
            drafts.map((d, i) => (i === k + drafts.length ? { ...d, dose: undefined } : d)),
          );
          setError(messageOf(err));
        } else setError(messageOf(err));
      }
      setSaving(false);
    }
  };

  const notes = (
    <>
      {already.length > 0 && (
        <Message>
          <strong>Already marked:</strong>
          <ul>
            {already.map((s) => (
              <li key={s} className="break-words">
                {s}
              </li>
            ))}
          </ul>
        </Message>
      )}
      {read.notSaved.length > 0 && (
        <Message>
          <strong>Not saved:</strong>
          <ul>
            {read.notSaved.map((s) => (
              <li key={s} className="break-words">
                “{s}”
              </li>
            ))}
          </ul>
        </Message>
      )}
      {error && (
        <Message tone="error" reveal>
          {error}
        </Message>
      )}
    </>
  );

  if (!drafts.length && oneConfirm(doses))
    return (
      <Confirm
        {...{ doses, zone, now, notes, saving, onClose }}
        heard={read.heard}
        onRemove={(i) => setDose(i, null)}
        onPick={() => setPicking('all')}
        onGiven={() =>
          void save(doses.map((d) => ({ ...d, check: null, confirmed: d.checkId ?? d.confirmed })))
        }
      />
    );

  const count = drafts.length + doses.length;
  const only = doses.length
    ? count === 1
      ? 'entry'
      : 'entries'
    : count === 1
      ? 'reading'
      : 'readings';
  return (
    <Sheet
      title={count ? 'Is this right?' : already.length ? 'Nothing to save' : 'No reading found'}
      onClose={onClose}
    >
      <p className="mt-3 break-words">
        <span className="font-bold">Heard:</span> {read.heard ? `“${read.heard}”` : 'nothing'}
      </p>
      {!count && !already.length && (
        <p className="mt-3" role="status">
          I did not find a reading in that. Nothing was saved.
        </p>
      )}
      {count > 0 && (
        <ul className="mt-4 border-t border-line" aria-label="Check these">
          {doses.map((d, i) => (
            <DoseCard
              key={`${d.itemId}|${d.at}|${d.choices?.length}`}
              dose={d}
              zone={zone}
              now={now}
              onChange={(next) => setDose(i, next)}
              onPick={() => setPicking(i)}
            />
          ))}
          {drafts.map((d, i) => (
            <li key={i} className="border-b border-line py-4">
              <p className="font-bold">{draftName(d)}</p>
              <p className="text-heading font-extrabold tabular-nums">{draftValue(d)}</p>
              {d.kind === 'bp' && d.pulse !== null && (
                <p className="tabular-nums">Pulse {d.pulse}</p>
              )}
              <p>{timeText(d.takenAt, zone, now)}</p>
              {d.dose && (
                <p className="font-bold">
                  Ticks <bdi>{d.dose.name}</bdi> {formatHHMM(d.dose.hhmm)}
                </p>
              )}
              {(problems[i] || d.ask.length > 0) && (
                <Message tone="warning">{d.ask.length ? d.ask.join(' ') : problems[i]}</Message>
              )}
              {!problems[i] && draftUnusual(d) && (
                <Message tone="warning">
                  <strong>Check the number.</strong> It is far from most readings.
                </Message>
              )}
              {!problems[i] &&
                d.kind === 'bp' &&
                overBpLimit(d.systolic!, d.diastolic!, limit) &&
                now - Date.parse(d.takenAt!) <= 6 * 60 * 60_000 && (
                  <Message tone="warning">
                    At or above the family’s alert limit ({bpLimitText(limit!)}). Saving it tells
                    everyone with alerts on.
                  </Message>
                )}
              {d.same && (
                <Message tone="warning">
                  <bdi>{d.same.by}</bdi> already logged {draftTitle(d)} at{' '}
                  {formatHHMM(utcToLocal(d.same.at, zone).hhmm)}. Remove this one if it is the same.
                </Message>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                <Button
                  small
                  variant={problems[i] ? 'primary' : 'ghost'}
                  aria-label={`${problems[i] ? 'Fill in' : 'Edit'} ${draftTitle(d)}`}
                  onClick={() => setEditing(i)}
                >
                  {problems[i] ? 'Fill in' : 'Edit'}
                </Button>
                <Button
                  small
                  variant="ghost"
                  aria-label={`Remove ${draftTitle(d)}`}
                  onClick={() => setDrafts(drafts.filter((_, k) => k !== i))}
                >
                  Remove
                </Button>
                {d.dose && (
                  <Button
                    small
                    variant="ghost"
                    aria-label={`Don’t tick ${d.dose.name} ${formatHHMM(d.dose.hhmm)}`}
                    onClick={() =>
                      setDrafts(drafts.map((x, k) => (k === i ? { ...x, dose: undefined } : x)))
                    }
                  >
                    Don’t tick
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {notes}
      {count > 0 && (
        <Button
          className="mt-6"
          pendingLabel={saving && 'Saving…'}
          onClick={() => void save(doses)}
        >
          {problems.some(Boolean) ? 'Fill in what is missing' : `Save ${count} ${only}`}
        </Button>
      )}
      {again}
      <Button variant="ghost" className="mt-4" onClick={onClose} disabled={saving}>
        {count ? 'Cancel, save nothing' : 'Close'}
      </Button>
    </Sheet>
  );
}

const tick = (d: Draft) => (d.dose ? { dose: { itemId: d.dose.itemId, at: d.dose.at } } : {});

/** "Lantus 8:00 AM given. Saved 2 readings." */
function savedText(drafts: Draft[], doses: DoseDraft[], zone: string, now: number): string {
  const DONE = { given: 'given', skipped: 'skipped', undo: 'undone' };
  const n = drafts.length;
  const past = [...drafts, ...doses].some(
    (d) => d.takenAt && careDate(d.takenAt, zone) !== careDate(now, zone),
  );
  return [
    doses.length > 3
      ? `${doses.length} doses marked.`
      : doses.map((d) => `${doseLabel(d, zone, now)} ${DONE[d.action]}.`).join(' '),
    n && `Saved ${n} ${n === 1 ? 'reading' : 'readings'}.`,
    past ? 'Those from another day are in History.' : n && 'See the readings further down.',
  ]
    .filter(Boolean)
    .join(' ');
}

const ACTION = { given: 'Given', skipped: 'Skipped', undo: 'Undo' };

/** FR-1748: what was given, when, and one button. */
function Confirm({
  heard,
  doses,
  zone,
  now,
  notes,
  saving,
  onRemove,
  onPick,
  onGiven,
  onClose,
}: {
  heard: string;
  doses: DoseDraft[];
  zone: string;
  now: number;
  notes: ReactNode;
  saving: boolean;
  onRemove: (i: number) => void;
  onPick: () => void;
  onGiven: () => void;
  onClose: () => void;
}) {
  const ask = doses.find((d) => !d.takenAt);
  const check = doses[0]!.check;
  const times = new Set(doses.map((d) => d.takenAt));
  const given = !ask && (
    <Button
      key="given"
      variant={check ? 'ghost' : 'primary'}
      className={check ? 'mt-4' : 'mt-6'}
      pendingLabel={saving && 'Saving…'}
      onClick={onGiven}
    >
      {check ? 'Yes, given' : 'Given'}
    </Button>
  );
  const cancel = (
    <Button
      key="cancel"
      variant={check ? 'primary' : 'ghost'}
      className={check ? 'mt-6' : 'mt-4'}
      onClick={onClose}
      disabled={saving}
    >
      Cancel
    </Button>
  );
  const pick = (
    <Button
      key="pick"
      variant={ask ? 'primary' : 'ghost'}
      className="mt-4"
      onClick={onPick}
      disabled={saving}
    >
      Pick a time
    </Button>
  );
  return (
    <Sheet title="Is this right?" onClose={onClose}>
      <p className="mt-3 break-words">“{heard}”</p>
      <ul className="mt-4 border-t border-line" aria-label="Check these">
        {doses.map((d, i) => (
          <li
            key={`${d.itemId}|${d.at}`}
            className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"
          >
            <div className="min-w-0">
              <p className="break-words font-bold">{doseLabel(d, zone, now)}</p>
              {d.doseText && <p className="break-words">{d.doseText}</p>}
              {times.size > 1 && d.takenAt && <p>Given {timeText(d.takenAt, zone, now)}</p>}
            </div>
            {doses.length > 1 && (
              <Button
                small
                variant="ghost"
                aria-label={`Remove ${doseLabel(d, zone, now)}`}
                onClick={() => onRemove(i)}
                disabled={saving}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!ask && times.size === 1 && (
        <p className="mt-4 text-heading font-extrabold">
          Given {timeText(doses[0]!.takenAt, zone, now)}
        </p>
      )}
      {ask && <Message tone="warning">{ask.askWhen ?? 'When was it given?'}</Message>}
      {check && <Message tone="warning">{check}</Message>}
      {notes}
      {/* 003 FR-273: with a warning, the careful answer is the filled one and comes first. */}
      {check ? [cancel, given, pick] : [given, pick, cancel]}
    </Sheet>
  );
}

/** FR-1740 to FR-1744: one dose to check. */
function DoseCard({
  dose: d,
  zone,
  now,
  onChange,
  onPick,
}: {
  dose: DoseDraft;
  zone: string;
  now: number;
  onChange: (d: DoseDraft | null) => void;
  onPick: () => void;
}) {
  const label = doseLabel(d, zone, now);
  const remove = (
    <Button
      small
      variant={d.check ? 'primary' : 'ghost'}
      aria-label={`Remove ${label}`}
      onClick={() => onChange(null)}
    >
      Remove
    </Button>
  );
  if (d.choices)
    return (
      <li className="border-b border-line py-4">
        <p className="font-bold">Which one?</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {d.choices.map((c) => (
            <Button key={`${c.itemId}|${c.at}`} small onClick={() => onChange(c)}>
              {doseLabel(c, zone, now)}
            </Button>
          ))}
          {remove}
        </div>
      </li>
    );
  const when = d.action === 'given' && !d.takenAt;
  return (
    <li className="border-b border-line py-4">
      <p className="break-words font-bold">{label}</p>
      <p className="text-heading font-extrabold">{ACTION[d.action]}</p>
      {d.doseText && <p className="break-words">{d.doseText}</p>}
      {d.takenAt && <p>{timeText(d.takenAt, zone, now)}</p>}
      {when && <Message tone="warning">{d.askWhen ?? 'When was it given?'}</Message>}
      {d.check && <Message tone="warning">{d.check}</Message>}
      <div className="mt-3 flex flex-wrap gap-3">
        {d.action === 'given' && (
          <Button
            small
            variant={when ? 'primary' : 'ghost'}
            aria-label={`Pick a time: ${label}`}
            onClick={onPick}
          >
            Pick a time
          </Button>
        )}
        {/* 003 FR-273: with a warning, the careful answer is the filled one. */}
        {remove}
        {d.check && !when && (
          <Button
            small
            variant="ghost"
            aria-label={`Yes: ${label}`}
            onClick={() => onChange({ ...d, check: null, confirmed: d.checkId })}
          >
            {d.action === 'undo' ? 'Yes, undo' : 'Yes, given'}
          </Button>
        )}
      </div>
    </li>
  );
}

/** FR-1742: a given time picked by hand. The server checks it by 003 FR-284. */
function PickGiven({
  doses,
  zone,
  now,
  onClose,
  onDone,
}: {
  doses: DoseDraft[];
  zone: string;
  now: number;
  onClose: () => void;
  onDone: (takenAt: string) => void;
}) {
  const first = doses[0]!;
  const start = utcToLocal(first.takenAt ?? first.at ?? now, zone);
  const [date, setDate] = useState(start.date);
  const [hhmm, setHhmm] = useState(start.hhmm);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet
      title={doses.length > 1 ? 'When were they given?' : doseLabel(first, zone, now)}
      onClose={onClose}
    >
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!date || !hhmm) return setError('Pick a time.');
          const at = localToUtc(date, hhmm, zone);
          const problem = doses
            .map((d) =>
              d.at
                ? givenAtProblem({ at: d.at }, careDate(d.at, zone), at, zone, now)
                : at > now + 60_000
                  ? 'That time has not happened yet.'
                  : null,
            )
            .find(Boolean);
          if (problem) setError(problem);
          else onDone(new Date(Math.min(at, now)).toISOString());
        }}
      >
        <DayAndTime {...{ date, setDate, hhmm, setHhmm }} max={careDate(now, zone)} />
        {error && (
          <Message tone="error" reveal>
            {error}
          </Message>
        )}
        <Button type="submit" className="mt-6">
          Done
        </Button>
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Back
        </Button>
      </form>
    </Sheet>
  );
}

const BOX =
  'mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink';
function DayAndTime(p: {
  date: string;
  setDate: (v: string) => void;
  hhmm: string;
  setHhmm: (v: string) => void;
  max: string;
}) {
  return (
    <>
      <div className="mt-5">
        <label htmlFor="speak-day" className="block font-bold">
          Day
        </label>
        <input
          id="speak-day"
          type="date"
          value={p.date}
          max={p.max}
          onChange={(e) => p.setDate(e.target.value)}
          className={`${BOX} tabular-nums`}
        />
      </div>
      <div className="mt-5">
        <label htmlFor="speak-time" className="block font-bold">
          Time
        </label>
        <input
          id="speak-time"
          type="time"
          value={p.hhmm}
          onChange={(e) => p.setHhmm(e.target.value)}
          className={`${BOX} font-mono`}
        />
      </div>
    </>
  );
}

const num = (v: string) => (v.trim() === '' ? null : Number(v));
const str = (n: number | null) => (n === null ? '' : String(n));

/** Edit one card. It changes the card only; Save is still on the check screen. */
function EditDraft({
  draft,
  zone,
  now,
  onClose,
  onDone,
}: {
  draft: Draft;
  zone: string;
  now: number;
  onClose: () => void;
  onDone: (d: Draft) => void;
}) {
  const local = draft.takenAt ? utcToLocal(draft.takenAt, zone) : null;
  const today = careDate(now, zone);
  const [a, setA] = useState(
    str(
      draft.kind === 'urine' ? draft.volumeMl : draft.kind === 'bp' ? draft.systolic : draft.value,
    ),
  );
  const [low, setLow] = useState(str(draft.diastolic));
  const [pulse, setPulse] = useState(str(draft.pulse));
  const [date, setDate] = useState(local?.date ?? today);
  const [hhmm, setHhmm] = useState(local?.hhmm ?? '');
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title={draftName(draft)} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const same = local && local.date === date && local.hhmm === hhmm;
          const at = same
            ? Date.parse(draft.takenAt!)
            : date && hhmm
              ? localToUtc(date, hhmm, zone)
              : null;
          if (at !== null && at > now + 60_000) return setError('That time has not happened yet.');
          const next: Draft = {
            ...draft,
            takenAt: at === null ? null : new Date(at).toISOString(),
            ask: [],
            ...(draft.kind === 'urine'
              ? { volumeMl: num(a) }
              : draft.kind === 'bp'
                ? { systolic: num(a), diastolic: num(low), pulse: num(pulse) }
                : { value: draft.unit ? num(a) : null }),
          };
          if (draftValue(next) !== draftValue(draft)) delete next.same;
          // FR-1746: another time is another check, or none.
          if (next.dose && next.takenAt !== draft.takenAt) delete next.dose;
          const problem = draftProblem(next);
          if (problem) setError(problem);
          else onDone(next);
        }}
      >
        {draft.ask.length > 0 && <Message>{draft.ask.join(' ')}</Message>}
        {draft.kind === 'bp' ? (
          <>
            <Field
              label="Systolic (top)"
              hint="mmHg"
              inputMode="numeric"
              value={a}
              onChange={(e) => setA(e.target.value)}
            />
            <Field
              label="Diastolic (bottom)"
              hint="mmHg"
              inputMode="numeric"
              value={low}
              onChange={(e) => setLow(e.target.value)}
            />
            <Field
              label="Pulse (optional)"
              inputMode="numeric"
              value={pulse}
              onChange={(e) => setPulse(e.target.value)}
            />
          </>
        ) : (
          (draft.kind === 'urine' || draft.unit) && (
            <Field
              label={`${draftName(draft)} (${draft.kind === 'urine' ? 'mL' : draft.unit})`}
              inputMode="decimal"
              value={a}
              onChange={(e) => setA(e.target.value)}
            />
          )
        )}
        <DayAndTime {...{ date, setDate, hhmm, setHhmm }} max={today} />
        {error && (
          <Message tone="error" reveal>
            {error}
          </Message>
        )}
        <Button type="submit" className="mt-6">
          Done
        </Button>
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Back
        </Button>
      </form>
    </Sheet>
  );
}
