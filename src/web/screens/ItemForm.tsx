import { useEffect, useId, useRef, useState } from 'react';
import { duplicateName, nameFull, nameProblem, validateName } from '../../shared/names';
import { GAP_HOURS, MAX_PER_DAY } from '../../shared/asNeeded';
import { typedNumber } from '../../shared/measurements';
import {
  DEFAULT_NAME,
  DOSE_TEXT_MAX,
  ITEM_KINDS,
  ITEM_NAME_MAX,
  KIND_LABEL,
  MAX_TIMES,
  UNIT_MAX,
  USUAL_BY_MAX,
  movesToday,
  nextHighAlert,
  passedToday,
  stopToday,
  stopTodayText,
  timesProblem,
  todayChange,
  unnamedInsulin,
  type ItemKind,
} from '../../shared/schedule';
import { isHighAlert } from '../../shared/today';
import { formatHHMM, zoneName } from '../../shared/tz';
import type { Schedule as ScheduleData, ScheduleItem, TodayBody } from '../../shared/types';
import { ApiFailure, api, messageOf, patchShown } from '../api';
import { Button } from '../components/Button';
import { Choice } from '../components/Choice';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Heading, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { CheckIcon, PlusIcon } from '../components/icons';
import { useFocusFirstError } from '../focus';
import { navigate, releaseLeaveGuard, useLeaveGuard, useTitle } from '../router';
import { openReadingNext } from '../handoff';
import { useSession } from '../session';
import { useSchedule } from './Schedule';
import { serverNow } from '../clock';

interface Draft {
  kind: ItemKind | null;
  name: string;
  times: string[];
  doseText: string;
  usualBy: string;
  unit: string;
  /** 012 FR-1112: as typed. */
  min: string;
  max: string;
  /** 013 FR-1301: a medicine given as needed, and its limits as typed. */
  asNeeded: boolean;
  gap: string;
  perDay: string;
  /** FR-147: the High-alert tick once someone touches it here; null until then. */
  highAlert: boolean | null;
}

const fromItem = (i: ScheduleItem): Draft => ({
  kind: i.kind,
  name: i.name,
  times: [...i.times],
  doseText: i.doseText ?? '',
  usualBy: i.usualBy ?? '',
  unit: i.unit ?? '',
  min: i.range?.[0] === null || !i.range ? '' : String(i.range[0]),
  max: i.range?.[1] === null || !i.range ? '' : String(i.range[1]),
  asNeeded: Boolean(i.asNeeded),
  gap: i.asNeeded?.gapHours?.toString() ?? '',
  perDay: i.asNeeded?.maxPerDay?.toString() ?? '',
  highAlert: null,
});

const numOrNull = typedNumber; // 012 FR-1115

/** FR-1112: the Blood sugar shortcut. */
const SUGAR = { name: 'Blood sugar', unit: 'mg/dL', min: '20', max: '600' };

const list = (times: string[]) => times.map(formatHHMM).join(times.length === 2 ? ' and ' : ', ');

const EMPTY: Draft = {
  kind: null,
  name: '',
  times: [''],
  doseText: '',
  usualBy: '',
  unit: '',
  min: '',
  max: '',
  asNeeded: false,
  gap: '',
  perDay: '',
  highAlert: null,
};

/**
 * 004 FR-346: Today's "Add new" reading page: an Other item with no times (it never alerts),
 * with picks for the usual readings.
 */
const READING: Draft = { ...EMPTY, kind: 'custom', times: [] };
const READING_PICKS = [
  { label: 'Blood sugar', name: 'Blood sugar', unit: 'mg/dL', min: '20', max: '600' },
  { label: 'Temperature', name: 'Temperature', unit: '°F', min: '90', max: '110' },
  { label: 'Oxygen', name: 'Oxygen', unit: '%', min: '50', max: '100' },
  { label: 'Pulse', name: 'Pulse', unit: 'beats a minute', min: '20', max: '250' },
  { label: 'Weight', name: 'Weight', unit: 'kg', min: '20', max: '300' },
  { label: 'Pain', name: 'Pain', unit: 'out of 10', min: '0', max: '10' },
  // 004 FR-351 (IMP-304): a note for the next person: no unit, so its entry is the text.
  { label: 'Note', name: 'Note', unit: '', min: '', max: '' },
];

/** Add (id undefined) or edit an item: FR-103 – FR-106, FR-110, FR-111. */
export function ItemForm({ id, reading = false }: { id?: string; reading?: boolean }) {
  const { me } = useSession();
  const dad = me.circle.recipientName;
  const { data, error: loadError } = useSchedule();
  const [item, setItem] = useState<ScheduleItem | null>(null);
  // 002 FR-132 (IMP-068): also count today's doses whose time already passed.
  // FR-135 (IMP-075): no default; null until the person picks.
  const [countToday, setCountToday] = useState<boolean | null>(null);
  const [countError, setCountError] = useState<string | null>(null);
  // 012 FR-1113 (IMP-088): "Blood sugar (mg/dL)" was picked in "What is it?".
  const [sugar, setSugar] = useState(false);
  // 002 FR-136 (IMP-096): "Exercise" was picked: an Other item kept as Exercise.
  const [exercise, setExercise] = useState(false);
  const [draft, setDraft] = useState<Draft>(reading ? READING : EMPTY);
  const [problems, setProblems] = useState<Partial<Record<keyof Draft, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<{
    before: string[];
    after: string[];
    /** Today's doses of this item already marked given or skipped (FR-110). */
    marked: { hhmm: string; status: string }[];
    /** FR-139: marked doses whose time Start now moves (no second dose), and times it adds. */
    moved: { from: string; to: string }[];
    /** IMP-285: open doses, already due, that Start now moves. */
    late: { from: string; to: string }[];
    added: string[];
  } | null>(null);
  const askRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (warning) askRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [warning]);
  const [pending, setPending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const { ref: formRef, focusError } = useFocusFirstError();
  useTitle(id ? 'Edit item' : reading ? 'Add a reading' : 'Add an item');

  // Fill the form once the item has loaded.
  useEffect(() => {
    if (!id || !data || item) return;
    const found = data.items.find((i) => i.id === id);
    if (found) {
      setItem(found);
      setDraft(fromItem(found));
    }
  }, [id, data, item]);

  const zone = data?.timeZone ?? me.circle.timeZone;
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setWarning(null);
    // 003 FR-219 (daily review 2026-12-10): fixing a field takes its error away at once.
    setProblems((p) => {
      const keys = Object.keys(patch) as (keyof Draft)[];
      if (!keys.some((k) => p[k] || (k === 'unit' && (p.min || p.max)))) return p;
      const next = { ...p };
      for (const k of keys) delete next[k];
      if (keys.includes('min') || keys.includes('max')) {
        delete next.min;
        delete next.max;
      }
      return next;
    });
  };
  // 002 FR-144 (daily review 2026-12-10): typed changes are not lost without asking.
  const base = item ? fromItem(item) : reading ? READING : EMPTY;
  const dirty = !pending && JSON.stringify(draft) !== JSON.stringify(base);
  useLeaveGuard(dirty);

  if (id && data && !item && !data.items.some((i) => i.id === id)) {
    return (
      <Screen tabs="schedule">
        <Heading>Edit item</Heading>
        <Message tone="error">That item has been stopped.</Message>
        <Button className="mt-6" onClick={() => navigate('/schedule')}>
          Back to the schedule
        </Button>
      </Screen>
    );
  }

  function check(): boolean {
    const p: typeof problems = {};
    if (!draft.kind) p.kind = 'Choose what this is.';
    const v = validateName(draft.name, ITEM_NAME_MAX);
    if (!v.ok)
      p.name =
        v.reason === 'empty' && draft.kind === 'medicine'
          ? draft.asNeeded
            ? 'Type the name of the medicine, like "Paracetamol".'
            : 'Give this set of medicines a name, like "Morning pills".'
          : v.reason === 'empty' && draft.kind === 'insulin'
            ? 'Type the name on the insulin pen, like "Lantus".' // FR-104 (IMP-316)
            : nameProblem(v.reason, ITEM_NAME_MAX);
    const prn = draft.kind === 'medicine' && draft.asNeeded;
    if (prn) {
      // 013 FR-1301.
      const whole = (v: string, lo: number, hi: number) =>
        v.trim() === '' || (/^\d+$/.test(v.trim()) && +v >= lo && +v <= hi);
      if (!whole(draft.gap, GAP_HOURS.min, GAP_HOURS.max))
        p.gap = `Enter whole hours, ${GAP_HOURS.min} to ${GAP_HOURS.max}, or leave it empty.`;
      if (!whole(draft.perDay, MAX_PER_DAY.min, MAX_PER_DAY.max))
        p.perDay = `Enter ${MAX_PER_DAY.min} to ${MAX_PER_DAY.max}, or leave it empty.`;
    } else {
      const wrong = timesProblem(draft.times, draft.kind === 'custom');
      if (wrong) p.times = wrong;
    }
    if ([...draft.doseText.trim()].length > DOSE_TEXT_MAX)
      p.doseText = `Up to ${DOSE_TEXT_MAX} characters.`;
    if ([...draft.unit.trim()].length > UNIT_MAX) p.unit = `Up to ${UNIT_MAX} characters.`;
    if (draft.kind === 'custom' && draft.unit.trim()) {
      const lo = numOrNull(draft.min);
      const hi = numOrNull(draft.max);
      if (lo !== null && !Number.isFinite(lo)) p.min = 'Enter a number, or leave it empty.';
      if (hi !== null && !Number.isFinite(hi)) p.max = 'Enter a number, or leave it empty.';
      else if (lo !== null && hi !== null && lo >= hi) p.max = 'Make this higher than the lowest.';
    }
    if ([...draft.usualBy.trim()].length > USUAL_BY_MAX)
      p.usualBy = `Up to ${USUAL_BY_MAX} characters.`;
    setProblems(p);
    // FR-135 (IMP-075): a passed time on a new item needs an answer, never a silent default.
    const passed = item || prn ? [] : passedToday(draft.times, serverNow(), zone).passed;
    const countMissing =
      passed.length > 0 && countToday === null
        ? `Choose whether to count today's ${list(passed)} ${passed.length === 1 ? 'dose' : 'doses'}.`
        : null;
    setCountError(countMissing);
    const ok = Object.keys(p).length === 0 && !countMissing;
    if (!ok) focusError(); // 003 FR-250
    return ok;
  }

  // 'all' (FR-110, IMP-284): start this and the change waiting for tomorrow now; asks like 'ask'.
  async function save(when: 'ask' | 'now' | 'tomorrow' | 'all') {
    setError(null);
    if (!check()) return;
    const prn = draft.kind === 'medicine' && draft.asNeeded;
    if (item && (when === 'ask' || when === 'all') && !prn) {
      const change = todayChange(item.todayTimes, draft.times, serverNow(), zone);
      if (change) {
        // FR-110: a dose already marked today makes "Start now" risky (it can add a dose).
        // IMP-340: without today's list the question cannot say what was already given, so a
        // failed read stops here and says so; it is never taken as "nothing marked".
        let today: TodayBody;
        try {
          today = await api<TodayBody>('GET', '/api/today');
        } catch (err) {
          return setError(messageOf(err));
        }
        const all = today.doses.filter((d) => d.itemId === item.id);
        const mine = all.filter((d) => d.record);
        // IMP-285: due already and not marked.
        const open = all
          .filter((d) => !d.record && Date.parse(d.at) <= serverNow())
          .map((d) => d.hhmm);
        const marked = mine.map((d) => ({ hhmm: d.hhmm, status: d.record!.status }));
        // FR-139: a marked dose already moved once counts for the time it moved to. One still
        // ahead (marked early) is not moved: Start now is refused for it (FR-117).
        const covered = mine
          .filter((d) => Date.parse(d.at) <= serverNow())
          .map((d) => d.movedTo?.hhmm ?? d.hhmm);
        const moves = movesToday(item.todayTimes, draft.times, covered, serverNow(), zone, open);
        const to = new Set(moves.moved.map((m) => m.to));
        return setWarning({
          ...change,
          after: change.after.filter((t) => !to.has(t)),
          marked,
          ...moves,
        });
      }
    }
    setPending(true);
    const fields = {
      name: draft.name,
      times: prn ? [] : draft.times,
      // 013 FR-1301.
      ...(prn
        ? {
            asNeeded: {
              gapHours: draft.gap.trim() ? Number(draft.gap) : null,
              maxPerDay: draft.perDay.trim() ? Number(draft.perDay) : null,
            },
          }
        : {}),
      doseText: draft.kind === 'custom' ? '' : draft.doseText,
      usualBy: draft.usualBy,
      unit: draft.kind === 'custom' ? draft.unit : '',
      range:
        draft.kind === 'custom' && draft.unit.trim()
          ? [numOrNull(draft.min), numOrNull(draft.max)]
          : null,
      ...(draft.highAlert !== null ? { highAlert: draft.highAlert } : {}),
    };
    try {
      const saved = item
        ? await api<ScheduleItem>('PUT', `/api/schedule/${item.id}`, {
            version: item.version,
            startsTomorrow: when === 'tomorrow',
            startsNow: when === 'now' || when === 'all',
            ...fields,
          })
        : await api<ScheduleItem>('POST', '/api/schedule', {
            kind: draft.kind,
            // FR-136: Exercise is an Other item kept as Exercise.
            ...(exercise && draft.kind === 'custom' ? { exercise: true } : {}),
            // FR-132: only meaningful while a time has passed today.
            countToday:
              !prn &&
              countToday === true &&
              passedToday(draft.times, serverNow(), zone).passed.length > 0,
            ...fields,
          });
      // FR-142: the list shows the saved item at once, never the one from before.
      patchShown<ScheduleData>('/api/schedule', (d) => ({
        ...d,
        items: d.items.some((i) => i.id === saved.id)
          ? d.items.map((i) => (i.id === saved.id ? saved : i))
          : [...d.items, saved],
      }));
      releaseLeaveGuard();
      if (reading) {
        // FR-346: back to Today, with the new reading's entry open.
        openReadingNext(saved.id);
        navigate('/');
      } else navigate('/schedule');
    } catch (err) {
      setPending(false);
      setWarning(null);
      if (err instanceof ApiFailure && err.code === 'schedule_conflict' && err.data.item) {
        const latest = err.data.item as ScheduleItem;
        setItem(latest);
        setDraft(fromItem(latest));
      }
      setError(messageOf(err));
    }
  }

  // FR-152 (IMP-231): as needed does not repeat; with no times nothing reminds.
  const prn = draft.kind === 'medicine' && draft.asNeeded;
  const reminds = !prn && !(draft.kind === 'custom' && draft.times.length === 0);
  const label = draft.name.trim() || 'this item';
  // 002 FR-151: a warning, never a refusal.
  const twin = duplicateName(draft.name, data?.items ?? [], item?.id);

  // FR-147: what the server will store, so the tick shows the truth while the name is typed.
  const highAlert =
    draft.kind !== null &&
    isHighAlert({
      kind: draft.kind,
      name: draft.name,
      highAlert: nextHighAlert(draft.kind, draft.name, draft.highAlert, item),
    });
  // FR-110 (IMP-284): a change saved earlier is waiting for tomorrow.
  const waiting = Boolean(item?.startsAt);

  const back = () => navigate(reading ? '/' : '/schedule');
  // 004 FR-346: names already on the list, so a pick is not offered twice.
  const have = new Set((data?.items ?? []).map((i) => i.name.toLocaleLowerCase('en')));

  return (
    <Screen>
      <Heading
        sub={
          reading
            ? 'For anything else to note on any day. It never sends alerts; change or stop it on the Schedule.'
            : `Times are in ${dad}'s time zone (${zoneName(zone)}).${prn ? '' : ' It repeats every day.'}`
        }
      >
        {item ? `Edit ${item.name}` : id ? 'Edit item' : reading ? 'Add a reading' : 'Add an item'}
      </Heading>
      {loadError && <Message tone="error">{loadError}</Message>}
      {/* 002 FR-133 (IMP-072): an edit page says it is loading, never "Add an item". */}
      {id && !item && !loadError && (
        <p role="status" className="mt-6 text-title font-bold">
          {data ? 'This item is not on the schedule.' : 'Loading…'}
        </p>
      )}
      {error && <Message tone="error">{error}</Message>}

      {(!id || item) && (
        <form
          ref={formRef}
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save(waiting ? 'tomorrow' : 'ask');
          }}
        >
          {reading ? (
            <fieldset className="mt-5">
              <legend className="font-bold">Pick one, or type your own below</legend>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {READING_PICKS.filter((p) => !have.has(p.name.toLocaleLowerCase('en'))).map((p) => (
                  <Button
                    key={p.name}
                    small
                    variant={draft.name === p.name ? 'primary' : 'ghost'}
                    aria-pressed={draft.name === p.name}
                    className="min-h-14 w-full px-2! text-center leading-tight"
                    onClick={() =>
                      set({ name: p.name, unit: p.unit, min: p.min, max: p.max, times: [] })
                    }
                  >
                    {p.label}
                  </Button>
                ))}
              </div>
            </fieldset>
          ) : item ? (
            <p className="mt-5 text-muted">
              <span className="font-bold text-ink">
                {item.exercise ? 'Exercise' : KIND_LABEL[item.kind]}
              </span>{' '}
              · to change the type, stop this item and add a new one.
            </p>
          ) : (
            <KindChoice
              value={sugar ? 'sugar' : exercise ? 'exercise' : draft.kind}
              error={problems.kind}
              onChange={(choice) => {
                // 012 FR-1113 (IMP-088): Blood sugar is an Other item filled from the shortcut.
                setSugar(choice === 'sugar');
                const leavingExercise = exercise;
                setExercise(choice === 'exercise');
                if (choice === 'exercise') {
                  // FR-136: an Other item; an empty or default name becomes "Walk".
                  const untouched = draft.times.length === 1 && draft.times[0] === '';
                  return set({
                    kind: 'custom',
                    ...(draft.name.trim() === '' ||
                    Object.values(DEFAULT_NAME).includes(draft.name) ||
                    sugar
                      ? { name: 'Walk' }
                      : {}),
                    ...(sugar ? { unit: '', min: '', max: '' } : {}),
                    ...(untouched ? { times: [] } : {}),
                  });
                }
                if (choice === 'sugar')
                  return set({
                    kind: 'custom',
                    ...SUGAR,
                    times: draft.times.length === 1 && draft.times[0] === '' ? [] : draft.times,
                  });
                const kind = choice;
                const leavingSugar = sugar;
                const usedDefault =
                  draft.name.trim() === '' ||
                  Object.values(DEFAULT_NAME).includes(draft.name) ||
                  leavingSugar ||
                  (leavingExercise && draft.name === 'Walk');
                // 012: an untouched empty time means "no times" for Other (FR-1101).
                const untouched = draft.times.length === 1 && draft.times[0] === '';
                set({
                  kind,
                  highAlert: null,
                  ...(usedDefault ? { name: DEFAULT_NAME[kind] } : {}),
                  ...(leavingSugar ? { unit: '', min: '', max: '' } : {}),
                  ...(kind === 'custom' && untouched ? { times: [] } : {}),
                  ...(kind !== 'custom' && draft.times.length === 0 ? { times: [''] } : {}),
                });
              }}
            />
          )}

          <Field
            // FR-104 (IMP-316): which insulin, never filled in or guessed.
            label={draft.kind === 'insulin' ? 'Name on the pen' : 'Name'}
            hint={
              draft.kind === 'insulin'
                ? 'As written on the pen, for example "Lantus".'
                : reading
                  ? 'For example "Temperature" or "Oxygen".'
                  : draft.kind === 'medicine'
                    ? prn
                      ? 'For example "Paracetamol".'
                      : 'For example "Morning pills" or "Night tablets".'
                    : exercise
                      ? 'For example "Morning walk" or "Physio exercises".'
                      : draft.kind === 'custom'
                        ? 'What is it? For example "Blood sugar", "Weight" or "Walk".'
                        : undefined
            }
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            limit={ITEM_NAME_MAX}
            full={nameFull(ITEM_NAME_MAX)}
            error={problems.name}
          />
          {unnamedInsulin(draft.kind, draft.name) && (
            // FR-104 (IMP-316): asked, never changed for them, and it can be saved as it is.
            <Message>
              Which insulin is it? Add the name on the pen, so two insulins are not mixed up.
            </Message>
          )}
          {twin && (
            <Message>There is already an item called {twin}. You can still save it.</Message>
          )}

          {draft.kind === 'custom' &&
            !item &&
            !reading &&
            !exercise &&
            draft.name !== SUGAR.name && (
              <Button
                variant="ghost"
                className="mt-5"
                onClick={() => set({ ...SUGAR, times: draft.times })}
              >
                Use Blood sugar (mg/dL, 20 to 600)
              </Button>
            )}

          {draft.kind === 'custom' && (
            <Field
              label="Unit (optional)"
              hint={
                exercise
                  ? 'Like "minutes" or "steps". Leave it empty if there is nothing to count: it is then just "Done".'
                  : 'Like "mg/dL", "kg" or "glasses". Leave it empty if there is nothing to count: it is then just "Done".'
              }
              value={draft.unit}
              onChange={(e) => set({ unit: e.target.value })}
              limit={UNIT_MAX}
              error={problems.unit}
            />
          )}
          {draft.kind === 'custom' && draft.unit.trim() && (
            <div className="grid grid-cols-2 gap-x-3">
              <Field
                label="Lowest (optional)"
                inputMode="decimal"
                value={draft.min}
                onChange={(e) => set({ min: e.target.value })}
                error={problems.min}
              />
              <Field
                label="Highest (optional)"
                inputMode="decimal"
                value={draft.max}
                onChange={(e) => set({ max: e.target.value })}
                error={problems.max}
              />
            </div>
          )}
          {draft.kind === 'custom' && draft.unit.trim() && (
            <p className="mt-2 text-muted">
              Numbers outside these are refused, to catch typing mistakes. The app never judges a
              number.
            </p>
          )}

          {draft.kind === 'medicine' &&
            (item ? (
              item.asNeeded && <p className="mt-5 font-bold">Given as needed</p>
            ) : (
              // 013 FR-1301: set times or as needed, chosen when adding.
              <Choice
                legend="When is it given?"
                name="when-given"
                options={[
                  { value: 'times', label: 'At set times' },
                  { value: 'prn', label: 'As needed, like a painkiller' },
                ]}
                value={draft.asNeeded ? 'prn' : 'times'}
                onChange={(v) => set({ asNeeded: v === 'prn' })}
              />
            ))}
          {draft.kind === 'medicine' && draft.asNeeded ? (
            <>
              <p className="mt-2 text-muted">
                No reminders. Today shows when it was last given and by whom, and asks first if it
                is given again too soon.
              </p>
              {/* 013 FR-1301 (IMP-195): whole words, no "…" for the number, and one under the
                  other: side by side the labels wrapped unevenly at Largest and the boxes did
                  not line up. */}
              <Field
                label="Fewest hours apart (optional)"
                inputMode="numeric"
                value={draft.gap}
                onChange={(e) => set({ gap: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                error={problems.gap}
              />
              <Field
                label="Most doses a day (optional)"
                inputMode="numeric"
                value={draft.perDay}
                onChange={(e) => set({ perDay: e.target.value.replace(/\D/g, '').slice(0, 2) })}
                error={problems.perDay}
              />
            </>
          ) : reading ? null : (
            <Times
              times={draft.times}
              optional={draft.kind === 'custom'}
              error={problems.times}
              onChange={(times) => set({ times })}
            />
          )}
          {!item && !reading && !(draft.kind === 'medicine' && draft.asNeeded) && (
            <StartsTomorrow
              times={draft.times}
              zone={zone}
              countToday={countToday}
              error={countError}
              onChange={(v) => {
                setCountToday(v);
                setCountError(null);
              }}
            />
          )}

          {draft.kind !== 'custom' && (
            <Field
              label="Dose (optional)"
              hint={
                draft.kind === 'medicine'
                  ? prn
                    ? 'How much each time, like "500 mg".'
                    : 'What is in this set, like "Metformin 500 mg, Amlodipine 5 mg".'
                  : draft.kind === 'insulin'
                    ? 'How many units, like "10 units". Only a reminder; the app records given or not given.'
                    : 'Like "10 units". Only a reminder; the app records given or not given.'
              }
              value={draft.doseText}
              onChange={(e) => set({ doseText: e.target.value })}
              limit={DOSE_TEXT_MAX}
              error={problems.doseText}
            />
          )}
          {(draft.kind === 'insulin' || (draft.kind === 'medicine' && !draft.asNeeded)) && (
            <HighAlert checked={highAlert} onChange={(v) => set({ highAlert: v })} />
          )}
          {!reading && (
            <Field
              label="Usually done by (optional)"
              hint={`Like "Mom" or "the caretaker".${reminds ? ' Everyone still gets reminders.' : ''}`}
              value={draft.usualBy}
              onChange={(e) => set({ usualBy: e.target.value })}
              limit={USUAL_BY_MAX}
              error={problems.usualBy}
            />
          )}

          {waiting && !warning && (
            <Message>
              This item already has a change starting tomorrow. What you save now starts with it;
              today stays as it is.
            </Message>
          )}
          {warning ? (
            <WhenToStart
              ref={askRef}
              label={label}
              warning={warning}
              pending={pending}
              onPick={(when) => void save(when)}
            />
          ) : (
            <Button type="submit" className="mt-6" pendingLabel={pending && 'Saving…'}>
              {waiting
                ? 'Save for tomorrow'
                : item
                  ? 'Save changes'
                  : reading
                    ? 'Add and log it now'
                    : 'Add to the schedule'}
            </Button>
          )}
          {waiting && !warning && (
            <Button
              variant="ghost"
              className="mt-4"
              disabled={pending}
              onClick={() => void save('all')}
            >
              Start everything now
            </Button>
          )}
          <Button variant="ghost" className="mt-4" onClick={back}>
            Cancel
          </Button>
          {item && (
            <Button variant="danger" className="mt-8" onClick={() => setStopping(true)}>
              Stop this item
            </Button>
          )}
        </form>
      )}

      {stopping && item && <StopSheet item={item} onClose={() => setStopping(false)} />}
    </Screen>
  );
}

/** 002 FR-147 (IMP-287): follows the kind and the name until someone taps it. */
function HighAlert({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const hintId = useId();
  return (
    <>
      <label className="mt-5 flex min-h-14 items-center gap-3 text-button font-bold">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={hintId}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-ink peer-checked:border-accent peer-checked:bg-accent peer-checked:text-on-accent peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-link"
        >
          {checked && <CheckIcon />}
        </span>
        High-alert medicine
      </label>
      <p id={hintId} className="mt-1 text-muted">
        For insulin and others where a second dose by mistake can do harm. Given early, it asks
        first and says who gave the last one. It is never part of Give all.
      </p>
    </>
  );
}

/** 002 FR-150 (improvements IMP-059): real radio circles, chosen or not. */
function KindChoice({
  value,
  error,
  onChange,
}: {
  value: ItemKind | 'sugar' | 'exercise' | null;
  error?: string;
  onChange: (k: ItemKind | 'sugar' | 'exercise') => void;
}) {
  const options: { value: ItemKind | 'sugar' | 'exercise'; label: string }[] = ITEM_KINDS.map(
    (k) => ({
      value: k,
      label: KIND_LABEL[k],
    }),
  );
  // 012 FR-1113 (IMP-088): Blood sugar before Other.
  options.splice(options.length - 1, 0, { value: 'sugar', label: 'Blood sugar (mg/dL)' });
  // 002 FR-136 (IMP-096): Exercise, also before Other.
  options.splice(options.length - 1, 0, { value: 'exercise', label: 'Exercise' });
  return (
    <Choice
      legend="What is it?"
      name="kind"
      options={options}
      value={value}
      onChange={onChange}
      error={error}
    />
  );
}

function Times({
  times,
  optional = false,
  error,
  onChange,
}: {
  times: string[];
  /** 012: Other items may have no times; then they never remind. */
  optional?: boolean;
  error?: string;
  onChange: (t: string[]) => void;
}) {
  const errId = useId();
  return (
    <fieldset className="mt-5" aria-describedby={error ? errId : undefined}>
      <legend className="font-bold">
        {times.length === 1 ? 'Time' : 'Times'}
        {optional && ' (optional)'}
      </legend>
      {optional && (
        <p className="text-muted">
          {times.length === 0
            ? 'No times: it never beeps. Log it any time from Today.'
            : 'It reminds at these times, like a medicine.'}
        </p>
      )}
      <ul className="mt-2 grid gap-3">
        {times.map((t, i) => (
          <li key={i} className="flex items-center gap-3">
            <input
              type="time"
              aria-label={`Time ${i + 1}`}
              // 003 FR-250: the empty or repeated time takes focus.
              aria-invalid={error && (!t || times.indexOf(t) !== i) ? true : undefined}
              value={t}
              onChange={(e) => onChange(times.map((x, j) => (j === i ? e.target.value : x)))}
              className="block min-h-14 flex-1 rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
            />
            {(times.length > 1 || optional) && (
              <Button
                small
                variant="ghost"
                aria-label={`Remove time ${i + 1}`}
                onClick={() => onChange(times.filter((_, j) => j !== i))}
              >
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p id={errId} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
      {times.length < MAX_TIMES && (
        <Button variant="ghost" className="mt-3" onClick={() => onChange([...times, ''])}>
          <PlusIcon />
          {times.length === 0 ? 'Add a time' : 'Add another time'}
        </Button>
      )}
    </fieldset>
  );
}

/** FR-130 (IMP-015): a new item's times that already passed today count from tomorrow (FR-109). */
function StartsTomorrow({
  times,
  zone,
  countToday,
  error,
  onChange,
}: {
  times: string[];
  zone: string;
  countToday: boolean | null;
  error: string | null;
  onChange: (v: boolean) => void;
}) {
  const { passed, ahead } = passedToday(times, serverNow(), zone);
  if (!passed.length) return null;
  const many = (n: number, one: string, more: string) => (n === 1 ? one : more);
  const doses = `${list(passed)} ${many(passed.length, 'dose', 'doses')}`;
  return (
    <>
      <Message>
        {countToday === null ? (
          <>
            {list(passed)} {many(passed.length, 'has', 'have')} already passed today. Choose below
            whether {many(passed.length, 'it counts', 'they count')} today or{' '}
            {many(passed.length, 'starts', 'start')} tomorrow.
          </>
        ) : countToday ? (
          <>
            {/* 002 FR-138 (review note): said before Save, since the alerts start at once. */}
            Today&apos;s {doses} will show on Today as overdue, so{' '}
            {many(passed.length, 'it', 'they')} can be given or skipped. Alerts for{' '}
            {many(passed.length, 'it', 'them')} start as soon as you save.
          </>
        ) : (
          <>
            {list(passed)} {many(passed.length, 'has', 'have')} already passed today, so{' '}
            {many(passed.length, 'it starts', 'they start')} tomorrow.
          </>
        )}
        {ahead.length > 0 && ` ${list(ahead)} ${many(ahead.length, 'is', 'are')} still today.`}
      </Message>
      {/* FR-132 (IMP-068): the person chooses; nothing passed is hidden without saying so. */}
      <Choice
        legend={`Also count today's ${doses}?`}
        name="count-today"
        options={[
          { value: 'tomorrow', label: 'No, start tomorrow' },
          { value: 'today', label: 'Yes, count it today' },
        ]}
        value={countToday === null ? null : countToday ? 'today' : 'tomorrow'}
        onChange={(v) => onChange(v === 'today')}
        error={error ?? undefined}
      />
    </>
  );
}

function StopSheet({ item, onClose }: { item: ScheduleItem; onClose: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 002 FR-134 (IMP-074): read today's records first, so a dose already given is never called
  // "still to come" (a caregiver could give it again).
  // FR-139: today's own doses of the item, not the schedule's times (a moved time is no dose).
  const [mine, setMine] = useState<
    { hhmm: string; at: string; status: string | null }[] | 'failed' | null
  >(null);
  useEffect(() => {
    let live = true;
    api<TodayBody>('GET', '/api/today')
      .then((t) => {
        if (!live) return;
        setMine(
          t.doses
            .filter((d) => d.itemId === item.id)
            .map((d) => ({ hhmm: d.hhmm, at: d.at, status: d.record?.status ?? null })),
        );
      })
      .catch(() => live && setMine('failed'));
    return () => {
      live = false;
    };
  }, [item.id]);
  const marked = mine;
  const today = mine && mine !== 'failed' ? stopToday(mine, serverNow()) : null;
  return (
    <Sheet title={`Stop ${item.name}?`} onClose={onClose}>
      <p className="mt-2 text-muted">
        It comes off the schedule from now on. Past records keep it.
      </p>
      {marked === null && (
        <p role="status" className="mt-4 font-bold">
          Checking today&apos;s doses…
        </p>
      )}
      {marked === 'failed' && (
        <Message>
          Today&apos;s doses could not be checked. Look at Today before giving any {item.name} dose.
        </Message>
      )}
      {today && (
        // Daily review 2026-12-10 (002 FR-143): one message for today, not two or three.
        <Message tone={today.dropped.length > 0 ? 'warning' : undefined}>
          {stopTodayText(today, item.name)}
        </Message>
      )}
      {error && <Message tone="error">{error}</Message>}
      <Button
        variant="danger-solid"
        className="mt-6"
        pendingLabel={pending && 'Stopping…'}
        onClick={async () => {
          setPending(true);
          try {
            await api('DELETE', `/api/schedule/${item.id}`, { version: item.version });
            // FR-142: a stopped item leaves the list at once.
            patchShown<ScheduleData>('/api/schedule', (d) => ({
              ...d,
              items: d.items.filter((i) => i.id !== item.id),
            }));
            releaseLeaveGuard();
            navigate('/schedule');
          } catch (err) {
            setPending(false);
            setError(messageOf(err));
          }
        }}
      >
        {/* FR-143 (IMP-231): the button names what it stops (DESIGN.md Sheet). */}
        <span className="min-w-0 break-words">Stop {item.name}</span>
      </Button>
      <Button data-autofocus variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-110: a question, not an error. The safer choice is the main button. */
function WhenToStart({
  ref,
  label,
  warning,
  pending,
  onPick,
}: {
  ref: React.Ref<HTMLElement>;
  label: string;
  warning: {
    before: string[];
    after: string[];
    marked: { hhmm: string; status: string }[];
    moved: { from: string; to: string }[];
    late: { from: string; to: string }[];
    added: string[];
  };
  pending: boolean;
  onPick: (when: 'now' | 'tomorrow') => void;
}) {
  const marked = warning.marked;
  const status = new Map(marked.map((m) => [m.hhmm, m.status]));
  // FR-139: a moved marked dose is never a second dose; only a real added time is a risk.
  const tomorrowFirst = marked.length > 0 && warning.added.length > 0;
  const now = (
    <>
      <Button
        variant={tomorrowFirst ? 'ghost' : 'primary'}
        className="mt-4"
        onClick={() => onPick('now')}
        disabled={pending}
        pendingLabel={!tomorrowFirst && pending && 'Saving…'}
      >
        Start now
      </Button>
      <p className="mt-2 text-muted">
        Today's list changes right away:{' '}
        {warning.after.length ? list(warning.after) : 'nothing more today'}.
      </p>
    </>
  );
  const tomorrow = (
    <>
      <Button
        variant={tomorrowFirst ? 'primary' : 'ghost'}
        className="mt-4"
        onClick={() => onPick('tomorrow')}
        disabled={pending}
        pendingLabel={tomorrowFirst && pending && 'Saving…'}
      >
        Start tomorrow
      </Button>
      <p className="mt-2 text-muted">
        Today stays as it is: {warning.before.length ? list(warning.before) : 'nothing more today'}.
      </p>
    </>
  );
  return (
    <section ref={ref} aria-labelledby="when-h" className="mt-6 scroll-mt-4">
      <div className="rounded-xl border-2 border-ink bg-surface px-4 py-3.5">
        <h2 id="when-h" className="text-title font-bold">
          When should this change start?
        </h2>
        <p className="mt-1">
          It changes what is left of {label} today. Still to come today now:{' '}
          {warning.before.length ? list(warning.before) : 'nothing'}. After the change:{' '}
          {warning.after.length ? list(warning.after) : 'nothing'}.
        </p>
        {warning.moved.map((m) => (
          <p key={m.from} className="mt-2 font-bold">
            Today's {formatHHMM(m.from)} dose was already{' '}
            {status.get(m.from) === 'skipped' ? 'skipped' : 'given'}, so with Start now it counts
            for {formatHHMM(m.to)}.{!warning.added.length && ' There is no second dose today.'}
          </p>
        ))}
        {warning.late.map((m) => (
          <p key={m.from} className="mt-2 font-bold">
            Today's {formatHHMM(m.from)} dose is not marked yet. With Start now it moves to{' '}
            {formatHHMM(m.to)}: one dose, not two.
          </p>
        ))}
        {tomorrowFirst && (
          <p className="mt-2 font-bold">
            Today's {list(marked.map((m) => m.hhmm))}{' '}
            {marked.length === 1 ? 'dose is' : 'doses are'} already marked, so starting now could
            add another dose today.
          </p>
        )}
      </div>
      {tomorrowFirst ? (
        <>
          {tomorrow}
          {now}
        </>
      ) : (
        <>
          {now}
          {tomorrow}
        </>
      )}
    </section>
  );
}
