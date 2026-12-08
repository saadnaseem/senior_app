import { useCallback, useEffect, useRef, useState } from 'react';
import type { DaySummary, HistoryBody } from '../../shared/history';
import { formatMl } from '../../shared/measurements';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen } from '../components/Screen';
import { AlertIcon, CheckIcon } from '../components/icons';
import { shortDate } from '../format';
import { useLive } from '../live';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';

/** FR-701, FR-702: every care day, newest first. */
export function History() {
  useTitle('History');
  const { me } = useSession();
  const [days, setDays] = useState<DaySummary[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const olderLoaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const body = await api<HistoryBody>('GET', '/api/history');
      const cut = body.days.at(-1)?.date ?? '';
      // Refresh the newest page; keep older pages already shown.
      setDays((prev) => [...body.days, ...(prev ?? []).filter((d) => d.date < cut)]);
      if (!olderLoaded.current) setMore(body.more);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useLive(load);

  async function older() {
    if (!days?.length) return;
    setLoadingMore(true);
    olderLoaded.current = true;
    try {
      const body = await api<HistoryBody>('GET', `/api/history?before=${days.at(-1)!.date}`);
      setDays([...days, ...body.days]);
      setMore(body.more);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Screen tabs="history">
      <Heading
        sub={`Every day of ${me.circle.recipientName}'s care chart. Tap a day to see or fix it.`}
      >
        History
      </Heading>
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
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!days} error={error} onRetry={() => void load()} />
      {days && (
        <ul className="-mx-5 mt-4 border-t border-line" aria-label="Care days">
          {days.map((d, i) => (
            <li key={d.date} className="border-b border-line">
              <DayRow day={d} today={i === 0} />
            </li>
          ))}
        </ul>
      )}
      {more && (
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

function DayRow({ day, today }: { day: DaySummary; today: boolean }) {
  const href = today ? '/' : `/history/${day.date}`;
  const doses = day.total === 0 ? 'No doses' : `${day.given} of ${day.total} given`;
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
        <span className="text-muted">
          Urine <span className="font-mono tabular-nums">{formatMl(day.urineTotalMl)}</span> ·{' '}
          {day.bpCount} BP
        </span>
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
