import { useEffect } from 'react';
import type { DayBody, LogEntry } from '../../shared/history';
import { doseKey, withDose } from '../../shared/today';
import { addDays, careDate, formatHHMM, utcToLocal } from '../../shared/tz';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Loading, Screen, Updating } from '../components/Screen';
import { DoseCard, DoseRow } from '../components/dose/DoseRow';
import { DoseSheets, type DoseSheet } from '../components/dose/DoseSheets';
import { AsNeededGrid, ReadingGrid } from '../components/dose/ReadingGrid';
import { ReadingSheets, readingFor, type ReadingSheet } from '../components/dose/ReadingSheets';
import { savedOn } from '../components/dose/saved';
import { useDoseActions } from '../components/dose/useDoseActions';
import { dateWithYear, logText, longDate, shortDate } from '../format';
import { realCareDate } from '../../shared/report';
import { useLive } from '../live';
import { useLoader } from '../loader';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { Readings } from './Readings';
import { serverNow, syncClock } from '../clock';

type DaySheet = DoseSheet | ReadingSheet;

/** A day's answer, and how far the server's clock is ahead of this phone's (010 FR-915). */
type TimedDay = DayBody & { ahead?: number };
const timed = (_: TimedDay | null, day: TimedDay): TimedDay => ({
  ...day,
  ahead: Date.parse(day.now) - Date.now(),
});

/** One past care day: FR-703 – FR-710. FR-732: a date that does not exist gets its own screen. */
export function Day({ date }: { date: string }) {
  return realCareDate(date) ? <DayView date={date} /> : <BadDay />;
}

/** FR-732 (IMP-143): "2026-02-31" says so, with no request and no Try again. */
function BadDay() {
  useTitle("That date isn't valid");
  return (
    <Screen tabs="history">
      <h1 className="text-heading font-extrabold tracking-tight">That date isn't valid</h1>
      <p className="mt-2">
        This address has a date that isn't on the calendar, so there's no day to show.
      </p>
      <a
        href="/history"
        onClick={(e) => {
          e.preventDefault();
          navigate('/history');
        }}
        className="mt-4 inline-flex min-h-12 items-center font-bold text-link underline"
      >
        Back to History
      </a>
    </Screen>
  );
}

function DayView({ date }: { date: string }) {
  useTitle(shortDate(date));
  const { me } = useSession();
  const dad = me.circle.recipientName;
  // NFR-211, FR-292 (IMP-254): what this day showed before, then the newest answer only.
  const {
    data: answer,
    updating,
    error: failed,
    code,
    reload: load,
    update,
  } = useLoader<TimedDay>(`/api/history/${date}`, timed);
  // IMP-182: a day outside the chart cannot be tried again; the way on is back to History.
  const unknown = code === 'day_unknown';
  const data = unknown ? null : answer;
  useShown('day', !!data); // NFR-213
  useLive(load);
  useEffect(() => {
    if (answer?.ahead !== undefined) syncClock(new Date(Date.now() + answer.ahead).toISOString());
  }, [answer]);
  const actions = useDoseActions<DaySheet>({
    apply: (dose) => update((day) => (day && withDose(day, dose)) ?? day),
    load,
  });
  const { sheet, setSheet, setNotice } = actions;

  const now = data?.ahead === undefined ? serverNow() : Date.now() + data.ahead;
  const zone = data?.timeZone ?? me.circle.timeZone;
  const today = careDate(now, zone);
  // 008 FR-738 (IMP-230): why there is no such day.
  const loadError = !unknown
    ? failed
    : date > today
      ? 'That day has not happened yet.'
      : date < me.circle.startDate
        ? `The chart started on ${dateWithYear(me.circle.startDate)}.`
        : failed;
  const on = `on ${shortDate(date)}`;
  const go = (d: string) => navigate(d >= today ? '/' : `/history/${d}`);

  return (
    <Screen tabs="history">
      <button
        type="button"
        onClick={() => navigate('/history')}
        className="min-h-12 font-bold text-link underline"
      >
        Back to History
      </button>
      <header className="mt-2">
        <h1 className="text-heading font-extrabold tracking-tight">{longDate(date)}</h1>
        <p className="mt-1 text-muted">{dad}</p>
      </header>
      <Updating show={updating} />
      <nav aria-label="Days" className="mt-4 grid grid-cols-2 gap-3">
        <Button
          small
          variant="ghost"
          disabled={!data || date <= data.startDate}
          onClick={() => go(addDays(date, -1))}
        >
          Previous day
        </Button>
        <Button small variant="ghost" onClick={() => go(addDays(date, 1))}>
          {addDays(date, 1) >= today ? 'Today' : 'Next day'}
        </Button>
      </nav>
      {loadError && <Message tone="error">{loadError}</Message>}
      {actions.error && (
        <Message tone="error" reveal>
          {actions.error}
        </Message>
      )}
      <Loading
        show={!data}
        error={loadError}
        onRetry={unknown ? () => navigate('/history') : () => void load()}
        retryLabel={unknown ? 'Back to History' : undefined}
      />
      {actions.notice && (
        <Message tone={actions.notice.tone} reveal>
          {actions.notice.text}
        </Message>
      )}
      {data && !data.editable && <Message>Days more than 30 days ago are view only.</Message>}

      {data && data.doses.length === 0 && (
        <p className="mt-6 text-muted">Nothing was on the schedule this day.</p>
      )}
      {data && data.doses.length > 0 && (
        <ul className="-mx-3 mt-4 flex flex-col gap-3" aria-label="Doses this day">
          {data.doses.map((d) => (
            <DoseCard key={doseKey(d)} dose={d} tint="bg-surface">
              <DoseRow
                dose={d}
                past={{ date, editable: data.editable }}
                saving={actions.saving.has(doseKey(d))}
                zone={zone}
                now={now}
                busy={actions.busy.has(doseKey(d))}
                // 008 FR-706: a past dose asks when it was given.
                onGiven={() => setSheet({ kind: 'time', dose: d })}
                onReading={() => setSheet(readingFor(d))}
                onSkip={() => setSheet({ kind: 'skip', dose: d })}
                // 008 FR-734 (IMP-188): a past day's record is always older than 5 minutes, so
                // Undo asks first, naming who recorded it and when (as 003 FR-258 on Today).
                onUndo={() => setSheet({ kind: 'undo', dose: d })}
                onChangeTime={() => setSheet({ kind: 'time', dose: d })}
              />
            </DoseCard>
          ))}
        </ul>
      )}

      {/* FR-291 (IMP-276): one place to add, then only what was recorded. */}
      {data?.editable && (
        <>
          <ReadingGrid title="Add a reading" logs={data.logs} onOpen={setSheet} />
          <AsNeededGrid logs={data.logs} onOpen={setSheet} />
        </>
      )}

      {data && (
        <Readings
          day={on}
          editable={data.editable}
          bp={data.bp}
          urine={data.urine}
          urineTotalMl={data.urineTotalMl}
          logs={data.logs}
          zone={zone}
          date={date}
          now={now}
          onAddBp={() => setSheet({ kind: 'bp' })}
          onAddUrine={() => setSheet({ kind: 'urine' })}
          onAddCustom={(l) => setSheet({ kind: 'value', item: l })}
          onChanged={load}
          onError={actions.setError}
          addButtons={false}
          hideEmpty
        />
      )}

      {data && <Log entries={data.log} date={date} zone={zone} />}

      <DoseSheets
        actions={actions}
        sheet={sheet}
        zone={zone}
        dateOf={() => date}
        now={now}
        past
        onClose={() => setSheet(null)}
      />
      <ReadingSheets
        sheet={sheet}
        zone={zone}
        dateOf={() => date}
        now={now}
        onClose={() => setSheet(null)}
        onSaved={async (day, what) => {
          setSheet(null);
          const text = savedOn('day', date, day, what);
          setNotice(text ? { tone: 'info', text } : null);
          await load();
        }}
      />
    </Screen>
  );
}

/** FR-704, FR-705. */
function Log({ entries, date, zone }: { entries: LogEntry[]; date: string; zone: string }) {
  return (
    <section className="mt-8" aria-labelledby="log-h">
      <h2 id="log-h" className="text-title font-bold">
        Everything recorded this day
      </h2>
      {entries.length === 0 ? (
        <p className="mt-1 text-muted">Nothing was recorded.</p>
      ) : (
        <ol className="-mx-5 mt-2 border-t border-line" aria-label="Log">
          {entries.map((e, i) => {
            const when = utcToLocal(e.at, zone);
            return (
              <li key={i} className="border-b border-line px-5 py-3">
                <p className="break-words">{logText(e, zone)}</p>
                <p className="text-muted">
                  {e.by} · {when.date === date ? '' : `${shortDate(when.date)}, `}
                  {formatHHMM(when.hhmm)}
                  {e.late && <span className="font-bold"> · Added later</span>}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
