import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ACTIVITY_Q_MAX,
  activityQuery,
  type ActivityBody,
  type ActivityEntry,
  type ActivityFilter,
  type ActivityWhat,
} from '../../shared/history';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { Heading, Screen } from '../components/Screen';
import { changeText, logText, shortDate } from '../format';
import { useLive } from '../live';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

/** FR-711: everything recorded on every care day, newest first. */
export function Activity() {
  useTitle('All activity');
  const { me } = useSession();
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [zone, setZone] = useState(me.circle.timeZone);
  const [next, setNext] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const olderLoaded = useRef(false);
  // FR-722 (IMP-016): narrow the list; the server applies it, so "Show more" pages it too.
  const [filter, setFilter] = useState<ActivityFilter>({});
  const [choices, setChoices] = useState<ActivityBody['choices'] | null>(null);
  const filterRef = useRef(filter);
  const filtered = Boolean(filter.what || filter.item || filter.who || filter.q);

  const load = useCallback(async () => {
    const f = filterRef.current;
    try {
      const body = await api<ActivityBody>('GET', `/api/history/activity${activityQuery(f)}`);
      if (filterRef.current !== f) return; // the filter changed while this was on its way
      const last = body.entries.at(-1);
      // Refresh the newest page; keep older pages already shown.
      setEntries((prev) => [
        ...body.entries,
        ...(last ? (prev ?? []).filter((e) => isOlder(e, last)) : []),
      ]);
      if (!olderLoaded.current) setNext(body.next);
      setZone(body.timeZone);
      setChoices(body.choices);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useLive(load);

  function change(next: ActivityFilter) {
    filterRef.current = next;
    olderLoaded.current = false;
    setFilter(next);
    setEntries(null);
    setNext(undefined);
    void load();
  }

  async function more() {
    if (!entries?.length || !next) return;
    setLoadingMore(true);
    olderLoaded.current = true;
    const asked = filterRef.current;
    try {
      const body = await api<ActivityBody>(
        'GET',
        `/api/history/activity${activityQuery(filterRef.current, next)}`,
      );
      // IMP-338: a page asked for under another filter is dropped; the newest list is added to.
      if (filterRef.current !== asked) return;
      setEntries((prev) => [...(prev ?? []), ...body.entries]);
      setNext(body.next);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Screen tabs="history">
      <button
        type="button"
        onClick={() => navigate('/history')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to History
      </button>
      <Heading
        sub={`Everything recorded for ${me.circle.recipientName}, newest first, with who did it and when.`}
      >
        All activity
      </Heading>
      {choices && (
        // Keyed by the search, so Clear filters empties the box too.
        <Filters key={filter.q ?? ''} filter={filter} choices={choices} onChange={change} />
      )}
      {error && <Message tone="error">{error}</Message>}
      {!entries && !error && (
        <p role="status" className="mt-6 text-title font-bold">
          Loading…
        </p>
      )}
      {entries && entries.length === 0 && !filtered && (
        <p className="mt-6 text-muted">Nothing has been recorded yet.</p>
      )}
      {entries && entries.length === 0 && filtered && (
        <div className="mt-6">
          <p role="status" className="text-muted">
            Nothing matches these filters.
          </p>
          <Button variant="ghost" className="mt-2" onClick={() => change({})}>
            Clear filters
          </Button>
        </div>
      )}
      {entries && entries.length > 0 && (
        <ol className="-mx-5 mt-4 border-t border-line" aria-label="All activity">
          {entries.map((e) => (
            <li key={e.key} className="border-b border-line px-5 py-3">
              <ActivityRow entry={e} zone={zone} />
            </li>
          ))}
        </ol>
      )}
      {next && (
        <Button
          variant="ghost"
          className="mt-4"
          onClick={() => void more()}
          pendingLabel={loadingMore && 'Loading…'}
        >
          Show more
        </Button>
      )}
    </Screen>
  );
}

const WHAT: { value: ActivityWhat | ''; label: string }[] = [
  { value: '', label: 'Everything' },
  { value: 'doses', label: 'Doses' },
  { value: 'bp', label: 'Blood pressure' },
  { value: 'urine', label: 'Urine' },
  { value: 'other', label: 'Other readings' },
  { value: 'schedule', label: 'Schedule changes' },
];

/** FR-722: three plain labelled lists, one per question. */
function Filters({
  filter,
  choices,
  onChange,
}: {
  filter: ActivityFilter;
  choices: ActivityBody['choices'];
  onChange: (f: ActivityFilter) => void;
}) {
  // A schedule item is a dose or an Other reading, so "Which item" only applies to those.
  const itemsApply =
    !filter.what ||
    filter.what === 'doses' ||
    filter.what === 'other' ||
    filter.what === 'schedule';
  // FR-736 (IMP-278): what is on the schedule first, then stopped items under their own heading.
  const itemOptions = (stopped: boolean) =>
    choices.items.filter((i) => i.stopped === stopped).map((i) => ({ value: i.id, label: i.name }));
  const [text, setText] = useState(filter.q ?? '');
  return (
    <section aria-label="Filter the list" className="mt-4">
      {/* 008 FR-725 (IMP-091): words in an item's name, who did it, or a note or reason. */}
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          onChange({ ...filter, q: text.trim() || undefined });
        }}
      >
        <Field
          label="Search"
          type="search"
          value={text}
          maxLength={ACTIVITY_Q_MAX}
          onChange={(e) => setText(e.target.value)}
          hint="A medicine, a person, or words from a note."
        />
        <Button type="submit" variant="ghost" className="mt-3">
          Search
        </Button>
      </form>
      <Pick
        label="Show"
        value={filter.what ?? ''}
        options={WHAT}
        onChange={(v) =>
          onChange({
            ...filter,
            what: (v || undefined) as ActivityWhat | undefined,
            item: v === 'bp' || v === 'urine' ? undefined : filter.item,
          })
        }
      />
      {itemsApply && (
        <Pick
          label="Which item"
          value={filter.item ?? ''}
          options={[{ value: '', label: 'All items' }, ...itemOptions(false)]}
          more={{ label: 'Stopped items', options: itemOptions(true) }}
          onChange={(v) => onChange({ ...filter, item: v || undefined })}
        />
      )}
      <Pick
        label="Done by"
        value={filter.who ?? ''}
        options={[
          { value: '', label: 'Anyone' },
          ...choices.people.map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={(v) => onChange({ ...filter, who: v || undefined })}
      />
    </section>
  );
}

function Pick({
  label,
  value,
  options,
  more,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  /** A second group under its own heading; left out when empty. */
  more?: { label: string; options: { value: string; label: string }[] };
  onChange: (v: string) => void;
}) {
  const id = useId();
  const option = (o: { value: string; label: string }) => (
    <option key={o.value} value={o.value}>
      {o.label}
    </option>
  );
  return (
    <div className="mt-4">
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 text-button text-ink"
      >
        {options.map(option)}
        {more && more.options.length > 0 && (
          <optgroup label={more.label}>{more.options.map(option)}</optgroup>
        )}
      </select>
    </div>
  );
}

/** The same order as the server: time, then key, both descending. */
function isOlder(e: ActivityEntry, than: ActivityEntry): boolean {
  return e.at < than.at || (e.at === than.at && e.key < than.key);
}

function ActivityRow({ entry: e, zone }: { entry: ActivityEntry; zone: string }) {
  const when = utcToLocal(e.at, zone);
  // FR-724: a schedule change opens Schedule changes; everything else opens its care day.
  // 004 FR-352: a setting change opens Family, where the setting is.
  const href =
    e.kind === 'schedule'
      ? '/schedule/changes'
      : e.kind === 'setting'
        ? '/family'
        : `/history/${e.date}`;
  const text =
    e.kind === 'schedule'
      ? `${capital(changeText(e.change, e.itemName, e.fields))}`
      : e.kind === 'setting'
        ? e.text
        : logText(e, zone);
  return (
    <>
      <p className="break-words">{text}</p>
      <p className="text-muted">
        <bdi>{e.by}</bdi> · {shortDate(when.date)}, {formatHHMM(when.hhmm)}
        {e.late && <span className="font-bold"> · Added later</span>}
      </p>
      <a
        href={href}
        onClick={(ev) => {
          ev.preventDefault();
          navigate(href);
        }}
        className="inline-flex min-h-12 items-center font-bold text-link underline"
      >
        {e.kind === 'schedule'
          ? 'Open Schedule changes'
          : e.kind === 'setting'
            ? 'Open Family'
            : `Open ${shortDate(e.date)}`}
      </a>
    </>
  );
}

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
