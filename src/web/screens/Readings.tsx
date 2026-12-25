import { kindEdge, type Edge } from '../components/KindTag';
import { useRef, useState } from 'react';
import {
  NOTE_MAX,
  QUICK_VOLUMES,
  isNoteItem,
  noteMaxFor,
  noteTooLong,
  bpProblems,
  bpUnusual,
  entryText,
  formatMl,
  reading,
  savedWords,
  urineProblem,
  typedNumber,
  urineUnusual,
  valueProblem,
  type LogItem,
  type Measurement,
  bpLimitText,
  overBpLimit,
} from '../../shared/measurements';
import { isolate } from '../../shared/bidi';
import { addDays, formatHHMM, localToUtcPast, utcToLocal } from '../../shared/tz';
import { ApiFailure, api, messageOf, shown } from '../api';
import { longDate } from '../format';
import { newId } from '../live';
import { CORRECTION_DAYS } from '../../shared/history';
import { useSession } from '../session';
import type { AlertSettings } from '../../shared/types';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Sheet } from '../components/Sheet';
import { PlusIcon } from '../components/icons';
import { useFocusFirstError } from '../focus';

const num = (v: string) => (v.trim() === '' ? null : Number(v));
const str = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

/**
 * FR-313: an edit replaces the entry; a new one is added. FR-347 (IMP-247): every try from one open
 * sheet carries the same `requestId`, so a save that got no answer and is tried again is one entry.
 */
const saveEntry = (edit: Measurement | undefined, requestId: string, body: object) =>
  edit
    ? api('PUT', `/api/measurements/${edit.id}`, body)
    : api('POST', '/api/measurements', { ...body, requestId });

/** 004 FR-314: a reading for a check from the day before may be taken up to 2 hours after it. */
const LINK_AFTER_MS = 2 * 60 * 60_000;

/**
 * Time field shared by the sheets (FR-306): Dad's time on `date`. Default now on today;
 * on a past day (008) the given time, or empty so the person has to pick. With `dose` from an
 * earlier day still inside its 2-hour window, the default is now, and a time earlier than the
 * check's time means after midnight. FR-349: Day and Time go together at the top of a sheet, and
 * say what is wrong with them right there.
 */
function useTakenAt(
  zone: string,
  opened: string,
  now: number,
  initial?: string,
  dose?: { at: string; hhmm?: string },
  canMove = true,
) {
  // 004 FR-342 (IMP-130): the sheet keeps the day it was opened on, so a reading started at
  // 11:59 PM stays on that day when Today moves to the next one at midnight.
  // 004 FR-343: a new entry may go on another day in the correction window (008 FR-706).
  const [date, setDate] = useState(opened);
  const here = utcToLocal(now, zone);
  // 008 FR-706: the correction window, and never before the chart started.
  const { me } = useSession();
  const window30 = addDays(here.date, -CORRECTION_DAYS);
  const start = me.circle.startDate;
  const earliest = start > window30 ? start : window30;
  // A reading tied to a dose stays on that dose's day; an edit keeps its day (FR-343: new only).
  const pickDay = !dose && canMove;
  const isDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const late =
    dose?.hhmm !== undefined &&
    here.date !== date &&
    now - Date.parse(dose.at) >= 0 &&
    now - Date.parse(dose.at) <= LINK_AFTER_MS;
  const [hhmm, setHhmm] = useState(
    late && initial === dose?.hhmm ? here.hhmm : (initial ?? (here.date === date ? here.hhmm : '')),
  );
  // 003 FR-250: the field with the problem is marked, so focus can go to it.
  const [invalid, setInvalid] = useState<{ field: 'day' | 'time'; error: string } | null>(null);
  const savedOn = useRef<string | undefined>(undefined);
  const check = ():
    | { error: string; field: 'day' | 'time'; iso?: undefined }
    | { iso: string; error?: undefined; field?: undefined } => {
    if (!isDate) return { error: 'Pick a day.', field: 'day' };
    if (date > here.date) return { error: 'That day has not happened yet.', field: 'day' };
    if (date < earliest)
      return {
        field: 'day',
        error:
          earliest === start
            ? `Pick a day from ${longDate(start)}, when the chart started.`
            : `Pick a day in the last ${CORRECTION_DAYS} days.`,
      };
    if (!hhmm) return { error: 'Pick a time.', field: 'time' };
    const day = late && dose?.hhmm && hhmm < dose.hhmm ? addDays(date, 1) : date;
    const t = localToUtcPast(day, hhmm, zone, now); // 003 FR-284: the repeated hour
    if (t > now + 60_000) return { error: 'That time has not happened yet.', field: 'time' };
    return { iso: new Date(t).toISOString() };
  };
  const iso = () => {
    const r = check();
    setInvalid(r.field ? { field: r.field, error: r.error } : null);
    if (r.iso) savedOn.current = utcToLocal(r.iso, zone).date;
    return r;
  };
  /** 004 FR-345: whether a reading at the picked time would still send the BP alert. */
  const recent = () => {
    const r = check();
    return r.iso !== undefined && now - Date.parse(r.iso) <= 6 * 60 * 60_000;
  };
  const dad = me.circle.recipientName;
  const dayField = pickDay ? (
    <div className="mt-5">
      <label htmlFor="taken-on" className="block font-bold">
        Day
      </label>
      <p id="taken-on-hint" className="mt-1 text-muted">
        {/* 004 FR-343: whose day it is, for family in other time zones. */}
        {!isDate
          ? `Pick ${dad}'s day.`
          : date === here.date
            ? `Today, ${longDate(date)} (${dad}'s day)`
            : `${longDate(date)} (${dad}'s day)`}
      </p>
      <input
        id="taken-on"
        type="date"
        value={date}
        min={earliest}
        max={here.date}
        aria-describedby={invalid?.field === 'day' ? 'taken-error taken-on-hint' : 'taken-on-hint'}
        onChange={(e) => {
          const next = e.target.value;
          setDate(next);
          setInvalid(null);
          // A past day starts with no time, so a one-tap amount cannot save it at the current
          // clock time unseen (FR-306); back to today, the time is now again.
          setHhmm(next === here.date ? here.hhmm : '');
        }}
        aria-invalid={invalid?.field === 'day' || undefined}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink tabular-nums"
      />
    </div>
  ) : null;
  const timeField = (
    <div className="mt-5">
      <label htmlFor="taken-at" className="block font-bold">
        {here.date === date || late || !isDate ? 'Time' : `Time on ${longDate(date)}`}
      </label>
      <input
        id="taken-at"
        type="time"
        value={hhmm}
        onChange={(e) => {
          setHhmm(e.target.value);
          setInvalid(null);
        }}
        aria-invalid={invalid?.field === 'time' || undefined}
        aria-describedby={invalid?.field === 'time' ? 'taken-error' : undefined}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
      />
    </div>
  );
  const field = (
    <>
      {dayField}
      {timeField}
      {invalid && (
        <Message tone="error" id="taken-error">
          {invalid.error}
        </Message>
      )}
    </>
  );
  // FR-343: the care day the entry was saved on (the late-link path can land on the day before).
  return { field, iso, recent, day: () => savedOn.current };
}

/** 004 FR-320: the note limit, as 012 FR-1105. */
const noteProblem = (note: string) =>
  [...note.trim()].length > NOTE_MAX ? `Note: up to ${NOTE_MAX} characters.` : null;

/** 004 FR-320: an optional note on a BP reading or urine entry. */
function NoteField({
  value,
  hint,
  onChange,
  error,
}: {
  value: string;
  hint: string;
  onChange: (v: string) => void;
  error?: string | null;
}) {
  return (
    <Field
      label="Note (optional)"
      hint={hint}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      limit={NOTE_MAX}
      error={error}
    />
  );
}

export function BpSheet({
  title,
  zone,
  date,
  now,
  dose,
  edit,
  onClose,
  onSaved,
}: {
  title: string;
  zone: string;
  date: string;
  now: number;
  dose?: { itemId: string; at: string; hhmm?: string };
  edit?: Measurement;
  onClose: () => void;
  /** The day the entry was saved on (004 FR-343) and what was saved, "130/85" (FR-348). */
  onSaved: (day: string | undefined, what: string) => Promise<void>;
}) {
  const [sys, setSys] = useState(str(edit?.systolic));
  const [dia, setDia] = useState(str(edit?.diastolic));
  const [pulse, setPulse] = useState(str(edit?.pulse));
  const [note, setNote] = useState(edit?.note ?? '');
  // FR-308 (IMP-274): every field that is wrong, at once.
  const [problems, setProblems] = useState<Partial<Record<string, string>>>({});
  const [requestId] = useState(newId);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const pastDose = dose?.hhmm && utcToLocal(now, zone).date !== date ? dose.hhmm : undefined;
  const time = useTakenAt(
    zone,
    date,
    now,
    edit ? utcToLocal(edit.takenAt, zone).hhmm : pastDose,
    edit ? undefined : dose,
    !edit,
  );
  const err = (f: string) => problems[f] ?? null;
  const { ref, focusError } = useFocusFirstError();
  // FR-334: the reading the person was asked to check; changing any number asks again.
  const typed = reading({ systolic: num(sys), diastolic: num(dia), pulse: num(pulse) });
  const [checked, setChecked] = useState<string | null>(null);
  const asking = checked === typed;
  // FR-340: the family's limit, from the settings Today already asked for.
  const limit = shown<AlertSettings>('/api/alerts/settings')?.data.bpLimit ?? null;

  return (
    <Sheet title={title} onClose={onClose}>
      <form
        ref={ref}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const tooLong = noteProblem(note);
          const p = {
            ...bpProblems(num(sys), num(dia), num(pulse)),
            ...(tooLong ? { note: tooLong } : {}),
          };
          setProblems(p);
          if (Object.keys(p).length) return focusError();
          const t = time.iso();
          if (t.error !== undefined) return focusError(); // said under its field (FR-349)
          if (bpUnusual(num(sys), num(dia), num(pulse)) && !asking) {
            setChecked(typed);
            return;
          }
          setPending(true);
          try {
            await saveEntry(edit, requestId, {
              kind: 'bp',
              systolic: num(sys),
              diastolic: num(dia),
              pulse: num(pulse),
              note: note.trim() || null,
              takenAt: t.iso,
              dose: dose && { itemId: dose.itemId, at: dose.at },
            });
            await onSaved(time.day(), savedWords.bp(num(sys)!, num(dia)!));
          } catch (e2) {
            setError(messageOf(e2));
            setPending(false);
          }
        }}
      >
        {time.field}
        {/* T13b (live QA 10): at Largest "Diastolic (bottom)" takes two lines; the boxes line up
            by their bottoms, unless only one has an error under it. */}
        <div
          className={`grid grid-cols-2 gap-x-3 ${!err('systolic') === !err('diastolic') ? 'items-end' : ''}`}
        >
          {/* 004 FR-331 (improvements IMP-060). */}
          <Field
            label="Systolic (top)"
            hint="mmHg"
            inputMode="numeric"
            data-autofocus
            value={sys}
            onChange={(e) => setSys(e.target.value)}
            error={err('systolic')}
          />
          <Field
            label="Diastolic (bottom)"
            hint="mmHg"
            inputMode="numeric"
            value={dia}
            onChange={(e) => setDia(e.target.value)}
            error={err('diastolic')}
          />
        </div>
        <Field
          label="Pulse (optional)"
          inputMode="numeric"
          value={pulse}
          onChange={(e) => setPulse(e.target.value)}
          error={err('pulse')}
        />
        <NoteField
          value={note}
          hint='Like "left arm" or "after a walk".'
          onChange={setNote}
          error={err('note')}
        />
        {asking && (
          <Message>
            <strong>Check the numbers: {typed}.</strong> They are far from most readings. Save them
            if that is what the meter showed; otherwise change them above.
          </Message>
        )}
        {!edit && overBpLimit(num(sys) ?? 0, num(dia) ?? 0, limit) && (
          // 004 FR-340 (D-026): said before saving, in plain words. FR-345: only a recent one alerts.
          <Message tone="warning">
            <strong>This is at or above the family's alert limit ({bpLimitText(limit!)}).</strong>{' '}
            {time.recent()
              ? 'Saving it tells everyone with alerts on.'
              : 'It was taken earlier, so no alert is sent.'}
          </Message>
        )}
        {error && <Message tone="error">{error}</Message>}
        <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
          {asking ? `Yes, save ${typed}` : edit ? 'Save changes' : 'Save reading'}
        </Button>
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Cancel
        </Button>
      </form>
    </Sheet>
  );
}

export function UrineSheet({
  zone,
  date,
  now,
  edit,
  amounts = QUICK_VOLUMES,
  onClose,
  onSaved,
}: {
  zone: string;
  date: string;
  now: number;
  edit?: Measurement;
  /** 004 FR-352: the family's quick amounts, in their set order. */
  amounts?: number[];
  onClose: () => void;
  /** The day the entry was saved on (004 FR-343) and what was saved, "130/85" (FR-348). */
  onSaved: (day: string | undefined, what: string) => Promise<void>;
}) {
  const [custom, setCustom] = useState(str(edit?.volumeMl));
  const [note, setNote] = useState(edit?.note ?? '');
  const [requestId] = useState(newId);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 003 FR-250: a typed amount that is refused shows under its field, which gets focus.
  const [amountError, setAmountError] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();
  const [pending, setPending] = useState<number | 'custom' | null>(null);
  const time = useTakenAt(
    zone,
    date,
    now,
    edit && utcToLocal(edit.takenAt, zone).hhmm,
    undefined,
    !edit,
  );
  // 004 FR-335 (IMP-079): the typed amount the person was asked to check; a new number asks again.
  const [checked, setChecked] = useState<number | null>(null);
  const typed = num(custom);
  const asking = typed !== null && checked === typed;

  async function save(volumeMl: number | null, which: number | 'custom') {
    setError(null);
    setAmountError(null);
    const n = noteProblem(note);
    setNoteError(n);
    if (n) return focusError();
    const p = urineProblem(volumeMl);
    if (p) return which === 'custom' ? (setAmountError(p), focusError()) : setError(p);
    const t = time.iso();
    if (t.error !== undefined) return focusError(); // said under its field (FR-349)
    if (which === 'custom' && urineUnusual(volumeMl) && checked !== volumeMl) {
      setChecked(volumeMl);
      return;
    }
    setPending(which);
    try {
      await saveEntry(edit, requestId, {
        kind: 'urine',
        volumeMl,
        note: note.trim() || null,
        takenAt: t.iso,
      });
      await onSaved(time.day(), savedWords.urine(volumeMl!));
    } catch (e) {
      setError(messageOf(e));
      setPending(null);
    }
  }

  return (
    <Sheet
      title={
        edit ? `Change urine at ${formatHHMM(utcToLocal(edit.takenAt, zone).hhmm)}` : 'Add urine'
      }
      onClose={onClose}
    >
      <form
        ref={ref}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(num(custom), 'custom');
        }}
      >
        {/* 004 FR-343, FR-349: the day and time come first, as an amount button saves at once. */}
        {time.field}
        {!edit && (
          <>
            <p className="mt-5 text-muted">
              Tap an amount to save it, or type it. To add a note, type the note first.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {amounts.map((v) => (
                <Button
                  key={v}
                  variant="ghost"
                  onClick={() => void save(v, v)}
                  pendingLabel={pending === v && 'Saving…'}
                  disabled={pending !== null}
                >
                  <span className="tabular-nums">{formatMl(v)}</span>
                </Button>
              ))}
            </div>
          </>
        )}
        <Field
          label={edit ? 'Amount (mL)' : 'Other amount (mL)'}
          inputMode="numeric"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          error={amountError}
        />
        <NoteField value={note} hint='Like "in the night".' onChange={setNote} error={noteError} />
        {asking && (
          <Message>
            <strong>Check the number: {formatMl(typed)}.</strong> That&apos;s more than usual for
            one entry. Save it if that is what you measured; otherwise change it above.
          </Message>
        )}
        {error && <Message tone="error">{error}</Message>}
        <Button
          type="submit"
          className="mt-6"
          pendingLabel={pending === 'custom' && 'Saving…'}
          disabled={pending !== null && pending !== 'custom'}
        >
          {asking ? `Yes, save ${formatMl(typed)}` : edit ? 'Save changes' : 'Save reading'}
        </Button>
      </form>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** 012 FR-1104/FR-1105: a number in the item's unit (or just Done), a note, and the time. */
export function ValueSheet({
  title,
  item,
  zone,
  date,
  now,
  dose,
  edit,
  onClose,
  onSaved,
}: {
  title: string;
  item: {
    itemId: string;
    name: string;
    unit: string | null;
    range?: [number | null, number | null] | null;
    /** 013: an as-needed medicine is marked "given", not "done". */
    medicine?: boolean;
  };
  zone: string;
  date: string;
  now: number;
  dose?: { itemId: string; at: string; hhmm?: string };
  edit?: Measurement;
  onClose: () => void;
  /** The day the entry was saved on (004 FR-343) and what was saved, "130/85" (FR-348). */
  onSaved: (day: string | undefined, what: string) => Promise<void>;
}) {
  const [value, setValue] = useState(str(edit?.value));
  const [requestId] = useState(newId);
  const [note, setNote] = useState(edit?.note ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const { ref, focusError } = useFocusFirstError();
  const pastDose = dose?.hhmm && utcToLocal(now, zone).date !== date ? dose.hhmm : undefined;
  const time = useTakenAt(
    zone,
    date,
    now,
    edit ? utcToLocal(edit.takenAt, zone).hhmm : pastDose,
    edit ? undefined : dose,
    !edit,
  );
  // 012 FR-1107: an entry keeps the unit it was saved with.
  // FR-1114 (IMP-214): a new one, the unit the item had at the picked time, once the server says.
  const [then, setThen] = useState<{
    unit: string | null;
    range: LogItem['range'];
    day: string;
  } | null>(null);
  const { unit, range } = edit
    ? { unit: edit.unit ?? null, range: item.range }
    : (then ?? { unit: item.unit, range: item.range });
  // 013 FR-1306 (IMP-187): the server's as-needed check, shown here; Save anyway confirms it.
  const [check, setCheck] = useState<string | null>(null);
  const parsed = (): number | null => typedNumber(value); // FR-1115
  // 004 FR-351 (IMP-304): on the Note item the note is the entry: asked for, up to 200 characters.
  const isNote = isNoteItem({ name: item.name, unit });
  const noteMax = noteMaxFor({ name: item.name, unit });

  return (
    <Sheet title={title} onClose={onClose}>
      <form
        ref={ref}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const n = unit ? parsed() : null;
          const p = valueProblem(n, unit, range ?? null);
          setProblem(p);
          const noteP = noteTooLong(note, noteMax)
            ? `Note: up to ${noteMax} characters.`
            : isNote && !note.trim()
              ? 'Type the note.'
              : null;
          setNoteError(noteP);
          if (p || noteP) return focusError();
          const t = time.iso();
          if (t.error !== undefined) return focusError(); // said under its field (FR-349)
          setPending(true);
          try {
            await saveEntry(edit, requestId, {
              kind: 'custom',
              itemId: item.itemId,
              value: n,
              ...(edit ? {} : { unit }),
              note: note.trim() || null,
              takenAt: t.iso,
              dose: dose && { itemId: dose.itemId, at: dose.at },
              ...(check ? { confirmed: true } : {}),
            });
            await onSaved(time.day(), savedWords.custom(item.name, n, unit));
          } catch (e2) {
            if (e2 instanceof ApiFailure && e2.code === 'as_needed_check') setCheck(e2.message);
            else if (e2 instanceof ApiFailure && e2.code === 'unit_changed') {
              setThen({
                unit: (e2.data.unit as string | null | undefined) ?? null,
                range: e2.data.range as LogItem['range'],
                day: time.day() ?? date,
              });
            } else setError(messageOf(e2));
            setPending(false);
          }
        }}
      >
        {time.field}
        {then && (
          <Message tone="warning">
            <p className="font-bold">
              {then.unit
                ? `${item.name} was in ${then.unit} on ${longDate(then.day)}. Check the number, then save.`
                : `${item.name} had no number on ${longDate(then.day)}. Save it as done, or pick another day.`}
            </p>
          </Message>
        )}
        {unit && (
          <Field
            label={`${item.name} (${unit})`}
            inputMode="decimal"
            data-autofocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            error={problem}
          />
        )}
        <Field
          label={isNote ? 'Note' : 'Note (optional)'}
          {...(isNote ? { 'data-autofocus': true } : {})}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          limit={noteMax}
          error={noteError}
        />
        {check && (
          <Message tone="warning">
            <p className="font-bold">{check}</p>
            <p className="mt-1">Save it only if it really was given then.</p>
          </Message>
        )}
        {error && <Message tone="error">{error}</Message>}
        <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
          {check
            ? 'Save anyway'
            : edit
              ? 'Save changes'
              : unit
                ? 'Save reading'
                : isNote
                  ? 'Save note'
                  : item.medicine
                    ? 'Mark given'
                    : 'Mark done'}
        </Button>
        <Button variant="ghost" className="mt-4" onClick={onClose}>
          Cancel
        </Button>
      </form>
    </Sheet>
  );
}

/**
 * 003 FR-232 / 004 FR-321 (IMP-044): the time column fits "12:59 PM" on one line at 390 px.
 * Shared by Today, a past day and the reading lists. NFR-220: above the text on a narrow row
 * (styles.css .entry).
 */
export const TIME_COL = 'entry-time';

/**
 * FR-321: a reading on its rows, the pulse on its own line ("120/80", then "pulse 72"). Only the
 * row layout changes; `reading()` stays one line for logs and labels.
 */
export function ReadingLines({ text }: { text: string }) {
  const [main, ...rest] = text.split(' · ');
  return (
    <>
      <p className="text-title font-bold break-words tabular-nums">{main}</p>
      {rest.map((line) => (
        <p key={line} className="font-bold tabular-nums">
          {line}
        </p>
      ))}
    </>
  );
}

function EntryList({
  entries,
  zone,
  text,
  label,
  editable,
  onEdit,
  onRemove,
  edge,
  name = text,
  inCard = false,
}: {
  entries: Measurement[];
  zone: string;
  text: (m: Measurement) => string;
  label: string;
  editable: boolean;
  onEdit: (m: Measurement) => void;
  onRemove: (m: Measurement) => void;
  /** 003 FR-283: the kind's coloured edge. */
  edge: Edge;
  /** 003 FR-296: what Edit and Remove call it, when "Given" or "Done" would not say. */
  name?: (m: Measurement) => string;
  /** 013 FR-1311: rows inside an as-needed medicine's own card (never a card in a card). */
  inCard?: boolean;
}) {
  return (
    <ul className={inCard ? 'mt-4' : '-mx-3 mt-2 flex flex-col gap-3'} aria-label={label}>
      {entries.map((m) => (
        <li
          key={m.id}
          data-edge={inCard ? undefined : edge}
          className={`entry min-h-[72px] ${inCard ? 'border-t border-line pt-3 pb-1 not-last:pb-3' : `rounded-xl border border-line shadow-sm bg-surface px-3 py-3 ${kindEdge(edge)}`}`}
        >
          <div className="entry-main">
            <span
              className={`${TIME_COL} font-mono text-title font-bold whitespace-nowrap tabular-nums`}
            >
              {formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}
            </span>
            <div className="entry-text">
              <ReadingLines text={text(m)} />
              {m.note && <p className="break-words">“{m.note}”</p>}
              <p className="text-muted">{m.by}</p>
              {/* 004 FR-344 (IMP-167): the buttons sit under the reading, not beside it, so the
                reading keeps the row's width at every text size. */}
              {editable && (
                <div className="mt-2 flex flex-wrap gap-3">
                  <Button
                    small
                    variant="ghost"
                    onClick={() => onEdit(m)}
                    aria-label={`Edit ${name(m)} at ${formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}`}
                  >
                    Edit
                  </Button>
                  <Button
                    small
                    variant="ghost"
                    onClick={() => onRemove(m)}
                    aria-label={`Remove ${name(m)} at ${formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}`}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** FR-303, FR-304, FR-307: the two sections under today's doses. */
export function Readings({
  bp,
  urine,
  urineTotalMl,
  logs = [],
  zone,
  date,
  now,
  onAddBp,
  onAddUrine,
  onAddCustom,
  onChanged,
  onError,
  day = 'today',
  editable = true,
  addButtons = true,
  hideEmpty = false,
  inCard = false,
}: {
  day?: string;
  editable?: boolean;
  /** 003 FR-266: Today has one "Log a reading" row, so its sections need no Add button. */
  addButtons?: boolean;
  /** 003 FR-282: Today leaves out a section with nothing logged. */
  hideEmpty?: boolean;
  /** 013 FR-1311: one as-needed medicine's doses, inside its card: no heading of its own. */
  inCard?: boolean;
  bp: Measurement[];
  urine: Measurement[];
  urineTotalMl: number;
  logs?: LogItem[];
  zone: string;
  /** Dad's care day shown, and the server's now: for the Edit sheets (FR-313). */
  date: string;
  now: number;
  onAddBp: () => void;
  onAddUrine: () => void;
  onAddCustom?: (item: LogItem) => void;
  onChanged: () => Promise<void>;
  onError: (m: string) => void;
}) {
  // FR-311: Remove asks first, naming the entry.
  const [confirm, setConfirm] = useState<{ m: Measurement; what: string } | null>(null);
  const [removing, setRemoving] = useState(false);
  // FR-312: what was just removed, with Undo, shown in its own section.
  const [removed, setRemoved] = useState<{ m: Measurement; what: string } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  // 013 FR-1306 (IMP-351): the server's check on putting an as-needed dose back.
  const [undoCheck, setUndoCheck] = useState<string | null>(null);
  // FR-313.
  const [editing, setEditing] = useState<{ m: Measurement; item?: LogItem } | null>(null);

  const hhmm = (m: Measurement) => formatHHMM(utcToLocal(m.takenAt, zone).hhmm);
  const ask = (text: (m: Measurement) => string) => (m: Measurement) =>
    setConfirm({ m, what: text(m) });
  const edit = (item?: LogItem) => (m: Measurement) => {
    setRemoved(null);
    setEditing({ m, item });
  };
  async function remove(m: Measurement, what: string) {
    setRemoving(true);
    setRemoved(null);
    setUndoError(null);
    setUndoCheck(null);
    try {
      await api('DELETE', `/api/measurements/${m.id}`);
      setRemoved({ m, what });
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setRemoving(false);
      setConfirm(null);
    }
    await onChanged();
  }
  async function undo(m: Measurement) {
    setUndoing(true);
    setUndoError(null);
    try {
      await api(
        'POST',
        `/api/measurements/${m.id}/restore`,
        undoCheck ? { confirmed: true } : undefined,
      );
      setRemoved(null);
      setUndoCheck(null);
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'as_needed_check') setUndoCheck(e.message);
      else setUndoError(messageOf(e));
    } finally {
      setUndoing(false);
    }
    await onChanged();
  }
  const section = (m: Measurement) => (m.kind === 'custom' ? m.itemId : m.kind);
  const undoNotice = (key: string | undefined) =>
    removed && section(removed.m) === key ? (
      <Message tone="info">
        <p className="font-bold">
          Removed {removed.what} at {hhmm(removed.m)}.
        </p>
        {undoError && <p className="mt-1 font-bold text-over-text">{undoError}</p>}
        {undoCheck && <p className="mt-1 font-bold text-over-text">{undoCheck}</p>}
        <Button
          small
          variant="ghost"
          className="mt-2"
          onClick={() => void undo(removed.m)}
          pendingLabel={undoing && 'Putting back…'}
          aria-label={
            undoCheck
              ? `Save anyway: put back ${removed.what} at ${hhmm(removed.m)}`
              : `Undo: put back ${removed.what} at ${hhmm(removed.m)}`
          }
        >
          {undoCheck ? 'Save anyway' : 'Undo'}
        </Button>
      </Message>
    ) : null;
  const saved = async () => {
    setEditing(null);
    await onChanged();
  };
  const urineText = (m: Measurement) => formatMl(m.volumeMl ?? 0);
  const customText = (m: Measurement) => entryText(m.value, m.unit);
  // 003 FR-296 (IMP-236): an entry with no number is named by its item, not "Given" or "Done".
  const named = (l: LogItem) => (m: Measurement) =>
    l.medicine || !m.unit ? l.name : customText(m);
  // 003 FR-282: an empty section is shown unless hidden, and always while its Undo is open.
  const show = (count: number, key: string) =>
    !hideEmpty || count > 0 || (removed !== null && section(removed.m) === key);
  return (
    <>
      {confirm && (
        <Sheet
          title={`Remove ${confirm.what} at ${hhmm(confirm.m)}?`}
          onClose={() => setConfirm(null)}
        >
          <p className="mt-2">
            It comes off the chart and out of the totals. History keeps it, with your name as the
            person who removed it.
          </p>
          <Button
            variant="danger-solid"
            className="mt-6"
            onClick={() => void remove(confirm.m, confirm.what)}
            pendingLabel={removing && 'Removing…'}
          >
            Remove {confirm.what}
          </Button>
          <Button data-autofocus variant="ghost" className="mt-3" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </Sheet>
      )}
      {editing?.m.kind === 'bp' && (
        <BpSheet
          title={`Change blood pressure at ${hhmm(editing.m)}`}
          zone={zone}
          date={date}
          now={now}
          edit={editing.m}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {editing?.m.kind === 'urine' && (
        <UrineSheet
          zone={zone}
          date={date}
          now={now}
          edit={editing.m}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {editing?.m.kind === 'custom' && editing.item && (
        <ValueSheet
          title={`Change ${isolate(editing.item.name)} at ${hhmm(editing.m)}`}
          item={editing.item}
          zone={zone}
          date={date}
          now={now}
          edit={editing.m}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {show(urine.length, 'urine') && (
        <section className="mt-8" aria-labelledby="urine-h">
          <h2 id="urine-h" className="text-title font-bold">
            Urine {day}
          </h2>
          {/* 004 FR-330 (improvements IMP-046): no "0 mL from 0 entries". */}
          {urine.length === 0 ? (
            <p className="mt-1 text-muted">Nothing logged yet.</p>
          ) : (
            <p className="mt-1">
              <span className="text-heading font-extrabold tabular-nums">
                {formatMl(urineTotalMl)}
              </span>
              <span className="ml-2 text-muted">
                from {urine.length} {urine.length === 1 ? 'entry' : 'entries'}
              </span>
            </p>
          )}
          {undoNotice('urine')}
          {urine.length > 0 && (
            <EntryList
              entries={urine}
              zone={zone}
              label="Urine entries"
              edge="urine"
              text={urineText}
              editable={editable}
              onEdit={edit()}
              onRemove={ask(urineText)}
            />
          )}
          {editable && addButtons && (
            <Button
              variant="ghost"
              className="mt-3"
              onClick={() => (setRemoved(null), onAddUrine())}
            >
              <PlusIcon />
              Add urine
            </Button>
          )}
        </section>
      )}

      {show(bp.length, 'bp') && (
        <section className="mt-8" aria-labelledby="bp-h">
          <h2 id="bp-h" className="text-title font-bold">
            Blood pressure {day}
          </h2>
          {undoNotice('bp')}
          {bp.length === 0 ? (
            <p className="mt-1 text-muted">No readings yet.</p>
          ) : (
            <EntryList
              entries={bp}
              zone={zone}
              label="Blood pressure readings"
              edge="bp"
              text={reading}
              editable={editable}
              onEdit={edit()}
              onRemove={ask(reading)}
            />
          )}
          {editable && addButtons && (
            <Button variant="ghost" className="mt-3" onClick={() => (setRemoved(null), onAddBp())}>
              <PlusIcon />
              Add a reading
            </Button>
          )}
        </section>
      )}

      {logs
        .filter((l) => show(l.entries.length, l.itemId))
        .map((l) => (
          <section
            key={l.itemId}
            className={inCard ? undefined : 'mt-8'}
            aria-label={`${isolate(l.name)} ${day}`}
          >
            {!inCard && (
              <h2 className="text-title font-bold break-words">
                <bdi>{l.name}</bdi> {day}
              </h2>
            )}
            {undoNotice(l.itemId)}
            {l.entries.length === 0 && inCard ? null : l.entries.length === 0 ? (
              <p className="mt-1 text-muted">Nothing logged yet.</p>
            ) : (
              <EntryList
                entries={l.entries}
                zone={zone}
                label={`${l.name} entries`}
                edge={l.medicine ? 'medicine' : 'custom'}
                // 013 FR-1304: an as-needed medicine's entry reads "Given".
                text={l.medicine ? () => 'Given' : customText}
                editable={editable}
                onEdit={edit(l)}
                onRemove={ask(named(l))}
                name={named(l)}
                inCard={inCard}
              />
            )}
            {editable && addButtons && onAddCustom && (
              <Button
                variant="ghost"
                className="mt-3"
                onClick={() => (setRemoved(null), onAddCustom(l))}
              >
                <PlusIcon />
                Add {l.name}
              </Button>
            )}
          </section>
        ))}
    </>
  );
}
