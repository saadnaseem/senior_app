import { useState } from 'react';
import {
  NOTE_MAX,
  QUICK_VOLUMES,
  bpProblem,
  bpUnusual,
  entryText,
  formatMl,
  reading,
  urineProblem,
  urineUnusual,
  valueProblem,
  type LogItem,
  type Measurement,
  bpLimitText,
  overBpLimit,
} from '../../shared/measurements';
import { addDays, formatHHMM, localToUtc, utcToLocal } from '../../shared/tz';
import { api, messageOf, shown } from '../api';
import { longDate } from '../format';
import type { AlertSettings } from '../../shared/types';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Sheet } from '../components/Sheet';
import { PlusIcon } from '../components/icons';
import { useFocusFirstError } from '../focus';

const num = (v: string) => (v.trim() === '' ? null : Number(v));
const str = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

/** FR-313: an edit replaces the entry; a new one is added. */
const saveEntry = (edit: Measurement | undefined, body: object) =>
  edit ? api('PUT', `/api/measurements/${edit.id}`, body) : api('POST', '/api/measurements', body);

/** 004 FR-314: a reading for a check from the day before may be taken up to 2 hours after it. */
const LINK_AFTER_MS = 2 * 60 * 60_000;

/**
 * Time field shared by the sheets (FR-306): Dad's time on `date`. Default now on today;
 * on a past day (008) the given time, or empty so the person has to pick. With `dose` from an earlier day still inside its 2-hour window, the
 * default is now, and a time earlier than the check's time means after midnight.
 */
function useTakenAt(
  zone: string,
  opened: string,
  now: number,
  initial?: string,
  dose?: { at: string; hhmm?: string },
) {
  // 004 FR-342 (IMP-130): the sheet keeps the day it was opened on, so a reading started at
  // 11:59 PM stays on that day when Today moves to the next one at midnight.
  const [date] = useState(opened);
  const here = utcToLocal(now, zone);
  const late =
    dose?.hhmm !== undefined &&
    here.date !== date &&
    now - Date.parse(dose.at) >= 0 &&
    now - Date.parse(dose.at) <= LINK_AFTER_MS;
  const [hhmm, setHhmm] = useState(
    late && initial === dose?.hhmm ? here.hhmm : (initial ?? (here.date === date ? here.hhmm : '')),
  );
  // 003 FR-250: a time problem marks the field, so focus can go to it.
  const [invalid, setInvalid] = useState(false);
  const check = (): { error: string; iso?: undefined } | { iso: string; error?: undefined } => {
    if (!hhmm) return { error: 'Pick a time.' };
    const day = late && dose?.hhmm && hhmm < dose.hhmm ? addDays(date, 1) : date;
    const t = localToUtc(day, hhmm, zone);
    if (t > now + 60_000) return { error: 'That time has not happened yet.' };
    return { iso: new Date(t).toISOString() };
  };
  const iso = () => {
    const r = check();
    setInvalid(r.error !== undefined);
    return r;
  };
  const field = (
    <div className="mt-5">
      <label htmlFor="taken-at" className="block font-bold">
        {here.date === date || late ? 'Time' : `Time on ${longDate(date)}`}
      </label>
      <input
        id="taken-at"
        type="time"
        value={hhmm}
        onChange={(e) => {
          setHhmm(e.target.value);
          setInvalid(false);
        }}
        aria-invalid={invalid || undefined}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
      />
    </div>
  );
  return { field, iso };
}

/** 004 FR-320: the note limit, as 012 FR-1105. */
const noteProblem = (note: string) =>
  [...note.trim()].length > NOTE_MAX
    ? { field: 'note' as const, message: `Note: up to ${NOTE_MAX} characters.` }
    : null;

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
  onSaved: () => Promise<void>;
}) {
  const [sys, setSys] = useState(str(edit?.systolic));
  const [dia, setDia] = useState(str(edit?.diastolic));
  const [pulse, setPulse] = useState(str(edit?.pulse));
  const [note, setNote] = useState(edit?.note ?? '');
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const pastDose = dose?.hhmm && utcToLocal(now, zone).date !== date ? dose.hhmm : undefined;
  const time = useTakenAt(
    zone,
    date,
    now,
    edit ? utcToLocal(edit.takenAt, zone).hhmm : pastDose,
    edit ? undefined : dose,
  );
  const err = (f: string) => (problem?.field === f ? problem.message : null);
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
          const p = bpProblem(num(sys), num(dia), num(pulse)) ?? noteProblem(note);
          setProblem(p);
          if (p) return focusError();
          const t = time.iso();
          if (t.error !== undefined) return (setError(t.error), focusError());
          if (bpUnusual(num(sys), num(dia), num(pulse)) && !asking) {
            setChecked(typed);
            return;
          }
          setPending(true);
          try {
            await saveEntry(edit, {
              kind: 'bp',
              systolic: num(sys),
              diastolic: num(dia),
              pulse: num(pulse),
              note: note.trim() || null,
              takenAt: t.iso,
              dose: dose && { itemId: dose.itemId, at: dose.at },
            });
            await onSaved();
          } catch (e2) {
            setError(messageOf(e2));
            setPending(false);
          }
        }}
      >
        <div className="grid grid-cols-2 gap-x-3">
          {/* 004 FR-331 (improvements IMP-060). */}
          <Field
            label="Systolic (top)"
            hint="mmHg"
            inputMode="numeric"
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
        {time.field}
        {asking && (
          <Message>
            <strong>Check the numbers: {typed}.</strong> They are far from most readings. Save them
            if that is what the meter showed; otherwise change them above.
          </Message>
        )}
        {!edit && overBpLimit(num(sys) ?? 0, num(dia) ?? 0, limit) && (
          // 004 FR-340 (D-026): said before saving, in plain words.
          <Message tone="warning">
            <strong>This is at or above the family's alert limit ({bpLimitText(limit!)}).</strong>{' '}
            Saving it tells everyone with alerts on.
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
  onClose,
  onSaved,
}: {
  zone: string;
  date: string;
  now: number;
  edit?: Measurement;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [custom, setCustom] = useState(str(edit?.volumeMl));
  const [note, setNote] = useState(edit?.note ?? '');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 003 FR-250: a typed amount that is refused shows under its field, which gets focus.
  const [amountError, setAmountError] = useState<string | null>(null);
  const { ref, focusError } = useFocusFirstError();
  const [pending, setPending] = useState<number | 'custom' | null>(null);
  const time = useTakenAt(zone, date, now, edit && utcToLocal(edit.takenAt, zone).hhmm);
  // 004 FR-335 (IMP-079): the typed amount the person was asked to check; a new number asks again.
  const [checked, setChecked] = useState<number | null>(null);
  const typed = num(custom);
  const asking = typed !== null && checked === typed;

  async function save(volumeMl: number | null, which: number | 'custom') {
    setError(null);
    setAmountError(null);
    const n = noteProblem(note);
    setNoteError(n?.message ?? null);
    if (n) return focusError();
    const p = urineProblem(volumeMl);
    if (p) return which === 'custom' ? (setAmountError(p), focusError()) : setError(p);
    const t = time.iso();
    if (t.error !== undefined) return (setError(t.error), focusError());
    if (which === 'custom' && urineUnusual(volumeMl) && checked !== volumeMl) {
      setChecked(volumeMl);
      return;
    }
    setPending(which);
    try {
      await saveEntry(edit, { kind: 'urine', volumeMl, note: note.trim() || null, takenAt: t.iso });
      await onSaved();
    } catch (e) {
      setError(messageOf(e));
      setPending(null);
    }
  }

  return (
    <Sheet title={edit ? 'Change urine' : 'Add urine'} onClose={onClose}>
      {!edit && (
        <>
          <p className="mt-2 text-muted">
            Tap the amount, or type it. To change the time or add a note, do that first.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {QUICK_VOLUMES.map((v) => (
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
      <form
        ref={ref}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save(num(custom), 'custom');
        }}
      >
        <Field
          label={edit ? 'Amount (mL)' : 'Other amount (mL)'}
          inputMode="numeric"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          error={amountError}
        />
        {time.field}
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
          {asking ? `Yes, save ${formatMl(typed)}` : edit ? 'Save changes' : 'Add amount'}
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
  };
  zone: string;
  date: string;
  now: number;
  dose?: { itemId: string; at: string; hhmm?: string };
  edit?: Measurement;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [value, setValue] = useState(str(edit?.value));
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
  );
  // 012 FR-1107: an entry keeps the unit it was saved with.
  const unit = edit ? (edit.unit ?? null) : item.unit;
  const parsed = (): number | null => {
    const v = value.trim().replace(',', '.');
    return v === '' ? null : Number(v);
  };

  return (
    <Sheet title={title} onClose={onClose}>
      <form
        ref={ref}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const n = unit ? parsed() : null;
          const p = valueProblem(n, unit, item.range ?? null);
          setProblem(p);
          const tooLong = [...note.trim()].length > NOTE_MAX;
          setNoteError(tooLong ? `Note: up to ${NOTE_MAX} characters.` : null);
          if (p || tooLong) return focusError();
          const t = time.iso();
          if (t.error !== undefined) return (setError(t.error), focusError());
          setPending(true);
          try {
            await saveEntry(edit, {
              kind: 'custom',
              itemId: item.itemId,
              value: n,
              note: note.trim() || null,
              takenAt: t.iso,
              dose: dose && { itemId: dose.itemId, at: dose.at },
            });
            await onSaved();
          } catch (e2) {
            setError(messageOf(e2));
            setPending(false);
          }
        }}
      >
        {unit && (
          <Field
            label={`${item.name} (${unit})`}
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            error={problem}
          />
        )}
        <Field
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          limit={NOTE_MAX}
          error={noteError}
        />
        {time.field}
        {error && <Message tone="error">{error}</Message>}
        <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
          {edit ? 'Save changes' : unit ? 'Save' : 'Mark done'}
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
 * Shared by Today, a past day and the reading lists.
 */
export const TIME_COL = 'w-[7.5rem] shrink-0';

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
}: {
  entries: Measurement[];
  zone: string;
  text: (m: Measurement) => string;
  label: string;
  editable: boolean;
  onEdit: (m: Measurement) => void;
  onRemove: (m: Measurement) => void;
}) {
  return (
    <ul className="-mx-5 mt-2 border-t border-line" aria-label={label}>
      {entries.map((m) => (
        <li
          key={m.id}
          className="flex min-h-[72px] items-center gap-4 border-b border-line px-5 py-2"
        >
          <span
            className={`${TIME_COL} font-mono text-title font-bold whitespace-nowrap tabular-nums`}
          >
            {formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}
          </span>
          <div className="min-w-0 flex-1">
            <ReadingLines text={text(m)} />
            {m.note && <p className="break-words">“{m.note}”</p>}
            <p className="text-muted">{m.by}</p>
          </div>
          {editable && (
            <div className="flex shrink-0 flex-col gap-2">
              <Button
                small
                variant="ghost"
                onClick={() => onEdit(m)}
                aria-label={`Edit ${text(m)} at ${formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}`}
              >
                Edit
              </Button>
              <Button
                small
                variant="ghost"
                onClick={() => onRemove(m)}
                aria-label={`Remove ${text(m)} at ${formatHHMM(utcToLocal(m.takenAt, zone).hhmm)}`}
              >
                Remove
              </Button>
            </div>
          )}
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
}: {
  day?: string;
  editable?: boolean;
  /** 003 FR-266: Today has one "Log a reading" row, so its sections need no Add button. */
  addButtons?: boolean;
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
      await api('POST', `/api/measurements/${m.id}/restore`);
      setRemoved(null);
    } catch (e) {
      setUndoError(messageOf(e));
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
        <Button
          small
          variant="ghost"
          className="mt-2"
          onClick={() => void undo(removed.m)}
          pendingLabel={undoing && 'Putting back…'}
          aria-label={`Undo: put back ${removed.what} at ${hhmm(removed.m)}`}
        >
          Undo
        </Button>
      </Message>
    ) : null;
  const saved = async () => {
    setEditing(null);
    await onChanged();
  };
  const urineText = (m: Measurement) => formatMl(m.volumeMl ?? 0);
  const customText = (m: Measurement) => entryText(m.value, m.unit);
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
          title={`Change reading at ${hhmm(editing.m)}`}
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
          title={`Change ${editing.item.name} at ${hhmm(editing.m)}`}
          item={editing.item}
          zone={zone}
          date={date}
          now={now}
          edit={editing.m}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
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
            text={urineText}
            editable={editable}
            onEdit={edit()}
            onRemove={ask(urineText)}
          />
        )}
        {editable && addButtons && (
          <Button variant="ghost" className="mt-3" onClick={() => (setRemoved(null), onAddUrine())}>
            <PlusIcon />
            Add urine
          </Button>
        )}
      </section>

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

      {logs.map((l) => (
        <section key={l.itemId} className="mt-8" aria-labelledby={`log-${l.itemId}`}>
          <h2 id={`log-${l.itemId}`} className="text-title font-bold break-words">
            {l.name} {day}
          </h2>
          {undoNotice(l.itemId)}
          {l.entries.length === 0 ? (
            <p className="mt-1 text-muted">Nothing logged yet.</p>
          ) : (
            <EntryList
              entries={l.entries}
              zone={zone}
              label={`${l.name} entries`}
              text={customText}
              editable={editable}
              onEdit={edit(l)}
              onRemove={ask(customText)}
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
