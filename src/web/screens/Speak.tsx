import { useEffect, useRef, useState } from 'react';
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
import { bpLimitText, overBpLimit } from '../../shared/measurements';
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
  onSaved: (count: number, days: string[]) => Promise<void>;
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
          else setError('Type what you measured.');
        }}
      >
        <Field
          label="What did you measure?"
          hint="Like “urine 200 ml, blood pressure 130 over 85”."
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
  onSaved: (count: number, days: string[]) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState(read.drafts);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // FR-1733: one id for this check screen, so a Save sent twice is saved once. A changed card is
  // a different Save only if the first one never arrived, which the same id also gets right.
  const [requestId] = useState(() => crypto.randomUUID());
  const limit = shown<AlertSettings>('/api/alerts/settings')?.data.bpLimit ?? null;
  const problems = drafts.map(draftProblem);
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

  const save = async () => {
    setError(null);
    const bad = problems.findIndex(Boolean);
    if (bad >= 0) return setEditing(bad);
    setSaving(true);
    try {
      await api('POST', '/api/speech/save', {
        requestId,
        entries: drafts.map((d) =>
          d.kind === 'urine'
            ? { kind: d.kind, volumeMl: d.volumeMl, takenAt: d.takenAt }
            : d.kind === 'bp'
              ? {
                  kind: d.kind,
                  systolic: d.systolic,
                  diastolic: d.diastolic,
                  pulse: d.pulse,
                  takenAt: d.takenAt,
                }
              : {
                  kind: d.kind,
                  itemId: d.itemId,
                  value: d.value,
                  unit: d.unit ?? null,
                  takenAt: d.takenAt,
                },
        ),
      });
      await onSaved(drafts.length, [...new Set(drafts.map((d) => careDate(d.takenAt!, zone)))]);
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
      } else setError(messageOf(err));
      setSaving(false);
    }
  };

  const count = drafts.length;
  return (
    <Sheet title={count ? 'Is this right?' : 'No reading found'} onClose={onClose}>
      <p className="mt-3 break-words">
        <span className="font-bold">Heard:</span> {read.heard ? `“${read.heard}”` : 'nothing'}
      </p>
      {!count && (
        <p className="mt-3" role="status">
          I did not find a reading in that. Nothing was saved.
        </p>
      )}
      {count > 0 && (
        <ul className="mt-4 border-t border-line" aria-label="Readings to check">
          {drafts.map((d, i) => (
            <li key={i} className="border-b border-line py-4">
              <p className="font-bold">{draftName(d)}</p>
              <p className="text-heading font-extrabold tabular-nums">{draftValue(d)}</p>
              {d.kind === 'bp' && d.pulse !== null && (
                <p className="tabular-nums">Pulse {d.pulse}</p>
              )}
              <p>{timeText(d.takenAt, zone, now)}</p>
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
                  {d.same.by} already logged {draftTitle(d)} at{' '}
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
              </div>
            </li>
          ))}
        </ul>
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
      {count > 0 && (
        <Button className="mt-6" pendingLabel={saving && 'Saving…'} onClick={() => void save()}>
          {problems.some(Boolean)
            ? 'Fill in what is missing'
            : `Save ${count} ${count === 1 ? 'reading' : 'readings'}`}
        </Button>
      )}
      {again}
      <Button variant="ghost" className="mt-4" onClick={onClose} disabled={saving}>
        {count ? 'Cancel, save nothing' : 'Close'}
      </Button>
    </Sheet>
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
  const box =
    'mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink';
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
        <div className="mt-5">
          <label htmlFor="speak-day" className="block font-bold">
            Day
          </label>
          <input
            id="speak-day"
            type="date"
            value={date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            className={`${box} tabular-nums`}
          />
        </div>
        <div className="mt-5">
          <label htmlFor="speak-time" className="block font-bold">
            Time
          </label>
          <input
            id="speak-time"
            type="time"
            value={hhmm}
            onChange={(e) => setHhmm(e.target.value)}
            className={`${box} font-mono`}
          />
        </div>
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
