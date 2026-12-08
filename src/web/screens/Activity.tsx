import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActivityBody, ActivityEntry } from '../../shared/history';
import { formatHHMM, utcToLocal } from '../../shared/tz';
import { api, messageOf } from '../api';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Screen } from '../components/Screen';
import { logText, shortDate } from '../format';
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

  const load = useCallback(async () => {
    try {
      const body = await api<ActivityBody>('GET', '/api/history/activity');
      const last = body.entries.at(-1);
      // Refresh the newest page; keep older pages already shown.
      setEntries((prev) => [
        ...body.entries,
        ...(last ? (prev ?? []).filter((e) => isOlder(e, last)) : []),
      ]);
      if (!olderLoaded.current) setNext(body.next);
      setZone(body.timeZone);
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useLive(load);

  async function more() {
    if (!entries?.length || !next) return;
    setLoadingMore(true);
    olderLoaded.current = true;
    try {
      const body = await api<ActivityBody>(
        'GET',
        `/api/history/activity?before=${encodeURIComponent(next)}`,
      );
      setEntries([...entries, ...body.entries]);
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
      {error && <Message tone="error">{error}</Message>}
      {entries && entries.length === 0 && (
        <p className="mt-6 text-muted">Nothing has been recorded yet.</p>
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

/** The same order as the server: time, then key, both descending. */
function isOlder(e: ActivityEntry, than: ActivityEntry): boolean {
  return e.at < than.at || (e.at === than.at && e.key < than.key);
}

function ActivityRow({ entry: e, zone }: { entry: ActivityEntry; zone: string }) {
  const when = utcToLocal(e.at, zone);
  const href = `/history/${e.date}`;
  return (
    <>
      <p className="break-words">{logText(e, zone)}</p>
      <p className="text-muted">
        {e.by} · {shortDate(when.date)}, {formatHHMM(when.hhmm)}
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
        Open {shortDate(e.date)}
      </a>
    </>
  );
}
