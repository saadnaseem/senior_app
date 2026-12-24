import { useState } from 'react';
import {
  CORRECTION_DAYS,
  jumpProblem,
  mergeHistory,
  type DaySummary,
  type HistoryBody,
  doseLine,
} from '../../shared/history';
import { formatMl } from '../../shared/measurements';
import { careDate } from '../../shared/tz';
import { api, messageOf } from '../api';
import { useShown } from '../perf';
import { serverNow } from '../clock';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen, Updating } from '../components/Screen';
import { AlertIcon, CheckIcon } from '../components/icons';
import { dateWithYear, shortDate } from '../format';
import { useLive } from '../live';
import { useLoader } from '../loader';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

/** FR-701, FR-702: every care day, newest first. */
export function History() {
  useTitle('History');
  const { me } = useSession();
  // FR-222, NFR-211, FR-292: the last answer at once, then the newest one.
  const {
    data,
    updating,
    error: loadError,
    reload,
    update,
  } = useLoader<HistoryBody>('/api/history', mergeHistory);
  const days = data?.days ?? null;
  useShown('history', !!days); // NFR-213
  const [olderError, setOlderError] = useState<string | null>(null);
  const error = olderError ?? loadError;
  const [loadingMore, setLoadingMore] = useState(false);
  useLive(reload);

  async function older() {
    if (!days?.length) return;
    setLoadingMore(true);
    setOlderError(null);
    try {
      const body = await api<HistoryBody>('GET', `/api/history?before=${days.at(-1)!.date}`);
      // IMP-177: joined to the latest list, not this function's copy: a live refresh may have landed.
      update((d) => d && { ...d, days: [...d.days, ...body.days], more: body.more });
    } catch (err) {
      setOlderError(messageOf(err));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Screen tabs="history">
      <Heading sub="Tap a day to see or fix it.">History</Heading>
      <Updating show={updating} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        {/* FR-712 */}
        <Button
          small
          variant="ghost"
          className="col-span-2"
          onClick={() => navigate('/history/activity')}
        >
          All activity
        </Button>
        <Button small variant="ghost" onClick={() => navigate('/trends')}>
          See trends
        </Button>
        <Button small variant="ghost" onClick={() => navigate('/report')}>
          Doctor report
        </Button>
        <Button small variant="ghost" className="col-span-2" onClick={() => navigate('/export')}>
          Download all data
        </Button>
      </div>
      {/* FR-721; short, so the first day is on the first screen at Largest (FR-740). */}
      <p className="mt-4">
        You can add or fix entries on today and the {CORRECTION_DAYS} days before.
      </p>
      <GoToDay
        start={me.circle.startDate}
        today={days?.[0]?.date ?? careDate(serverNow(), me.circle.timeZone)}
      />
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!days} error={error} onRetry={() => void reload()} shape="line" />
      {days && (
        <ul className="-mx-5 mt-4 border-t border-line" aria-label="Care days">
          {days.map((d, i) => (
            <li key={d.date} className="border-b border-line">
              <DayRow day={d} today={i === 0} />
            </li>
          ))}
        </ul>
      )}
      {data?.more && (
        <Button
          variant="ghost"
          className="mt-4"
          onClick={() => void older()}
          pendingLabel={loadingMore && 'Loading…'}
        >
          Show older days
        </Button>
      )}
    </Screen>
  );
}

/** FR-720 (IMP-016): open any day of the chart without scrolling. */
function GoToDay({ start, today }: { start: string; today: string }) {
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const errId = 'go-day-err';
  return (
    <form
      noValidate
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const p = jumpProblem(date, start, today);
        if (p === 'empty') return setError('Pick a day.');
        if (p === 'before_start')
          return setError(`The chart started on ${dateWithYear(start)}. Pick that day or later.`);
        if (p === 'future') return setError('Pick today or a day before.');
        setError(null);
        navigate(date === today ? '/' : `/history/${date}`);
      }}
    >
      <label htmlFor="go-day" className="block font-bold">
        Go to a day
      </label>
      {/* FR-740: the button goes under the date where both do not fit whole. */}
      <div className="mt-2 flex flex-wrap gap-3">
        <input
          id="go-day"
          type="date"
          value={date}
          min={start}
          max={today}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => {
            setDate(e.target.value);
            setError(null);
          }}
          className="block min-h-14 min-w-[min(100%,11rem)] flex-1 rounded-xl border-2 border-ink bg-surface px-3 text-ink tabular-nums"
        />
        <Button type="submit" small variant="ghost" className="shrink-0">
          Open day
        </Button>
      </div>
      {error && (
        <p id={errId} role="alert" className="mt-2 font-bold text-over-text">
          {error}
        </p>
      )}
    </form>
  );
}

/** 008 FR-702: "Urine 1,200 mL · 2 BP readings", or "No readings". */
function readingsLine(day: DaySummary): string {
  const parts = [
    day.urineTotalMl > 0 && `Urine ${formatMl(day.urineTotalMl)}`,
    day.bpCount > 0 && `${day.bpCount} BP ${day.bpCount === 1 ? 'reading' : 'readings'}`,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'No readings';
}

function DayRow({ day, today }: { day: DaySummary; today: boolean }) {
  const href = today ? '/' : `/history/${day.date}`;
  const doses = doseLine(day); // FR-723: the same count as Trends
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        navigate(href);
      }}
      className="flex min-h-[72px] flex-col justify-center px-5 py-3"
    >
      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-title font-bold">{today ? 'Today' : shortDate(day.date)}</span>
        {/* FR-702 (IMP-196d): only what was logged; never "Urine 0 mL · 0 BP". */}
        <span className="text-muted tabular-nums">{readingsLine(day)}</span>
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span>{doses}</span>
        {day.skipped > 0 && <span className="text-muted">· {day.skipped} skipped</span>}
        {day.notMarked > 0 ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-over-tint px-2 font-bold text-over-text">
            <AlertIcon /> {day.notMarked} not marked
          </span>
        ) : (
          day.total > 0 &&
          day.given + day.skipped === day.total && (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-done-tint px-2 font-bold text-done-text">
              <CheckIcon /> All marked
            </span>
          )
        )}
      </span>
    </a>
  );
}
