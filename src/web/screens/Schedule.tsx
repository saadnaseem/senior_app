import { isolate } from '../../shared/bidi';
import { limitsText } from '../../shared/asNeeded';
import { KindTag, kindEdge, kindShown } from '../components/KindTag';
import { useCallback, useEffect, useState } from 'react';
import { compareRows } from '../../shared/schedule';
import { careDate, formatHHMM, phoneZone, viewerTime, zonesDiffer } from '../../shared/tz';
import type { Schedule as ScheduleData, ScheduleItem } from '../../shared/types';
import { api, messageOf, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Heading, Loading, Screen, Updating } from '../components/Screen';
import { ChevronIcon, PlusIcon } from '../components/icons';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { serverNow } from '../clock';

/** Loads the schedule, and again whenever the phone comes back to the app. */
export function useSchedule() {
  // FR-222: draw the last answer at once, then refresh.
  // NFR-211: also an out-of-date copy, marked "Updating…" until the fresh one lands.
  const [data, setData] = useState<ScheduleData | null>(
    () => shown<ScheduleData>('/api/schedule')?.data ?? null,
  );
  const [updating, setUpdating] = useState(() => !!shown('/api/schedule')?.stale);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api<ScheduleData>('GET', '/api/schedule'));
      setError(null);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setUpdating(false);
    }
  }, []);
  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);
  return { data, error, load, updating };
}

function go(href: string) {
  return (e: React.MouseEvent) => {
    e.preventDefault();
    navigate(href);
  };
}

/** FR-101, FR-112, FR-115. */
export function Schedule() {
  useTitle('Schedule');
  const { me } = useSession();
  const dad = me.circle.recipientName;
  const { data, error, updating } = useSchedule();
  useShown('schedule', !!data); // NFR-213

  const zone = data?.timeZone ?? me.circle.timeZone;
  const mine = phoneZone();
  const now = serverNow();
  const showMine = zonesDiffer(zone, mine, now);
  const today = careDate(now, zone);

  const rows = (data?.items ?? [])
    // 012: an Other item with no times is one "Anytime" row, after the timed ones.
    .flatMap((item) =>
      (item.times.length ? item.times : ['']).map((hhmm) => ({
        item,
        hhmm,
        kind: item.kind,
        name: item.name,
      })),
    )
    .sort((a, b) => (!a.hhmm !== !b.hhmm ? (a.hhmm ? -1 : 1) : compareRows(a, b)));

  return (
    <Screen tabs="schedule">
      <Heading
        sub={
          showMine
            ? `${dad}'s daily care, in ${dad}'s time. Your time is shown under each.`
            : `${dad}'s daily care. Every item repeats each day.`
        }
      >
        Schedule
      </Heading>
      <Updating show={updating} />
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!data} error={error} shape="timed" />

      {data && rows.length === 0 && (
        <section className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-5">
          <h2 className="text-title font-bold">Nothing on the schedule yet</h2>
          <p className="mt-2 text-muted">
            Add {dad}'s insulin, medicines, blood pressure checks and anything else to track.
          </p>
          <Button className="mt-5" onClick={() => navigate('/schedule/new')}>
            <PlusIcon />
            Add {dad}'s first item
          </Button>
        </section>
      )}

      {rows.length > 0 && (
        <>
          <Button className="mt-4" onClick={() => navigate('/schedule/new')}>
            <PlusIcon />
            Add an item
          </Button>
          <ul className="-mx-3 mt-4 flex flex-col gap-3">
            {rows.map(({ item, hhmm }) => (
              <li
                key={`${item.id}-${hhmm}`}
                className="overflow-hidden rounded-xl border border-line shadow-sm bg-surface"
              >
                <Row
                  item={item}
                  hhmm={hhmm}
                  mine={showMine && hhmm ? viewerTime(today, hhmm, zone, mine) : null}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {data && (
        <a
          href="/schedule/changes"
          onClick={go('/schedule/changes')}
          className="mt-6 inline-flex min-h-12 items-center font-bold text-link underline"
        >
          Schedule changes
        </a>
      )}
    </Screen>
  );
}

function Row({
  item,
  hhmm,
  mine,
}: {
  item: ScheduleItem;
  hhmm: string;
  mine: { hhmm: string; dayShift: -1 | 0 | 1 } | null;
}) {
  const details = [
    item.doseText,
    item.unit && `in ${item.unit}`,
    item.asNeeded && limitsText(item.asNeeded),
    item.usualBy && `usually ${isolate(item.usualBy)}`,
    item.startsAt &&
      (item.times.join() === item.todayTimes.join()
        ? 'changes start tomorrow'
        : 'new times start tomorrow'),
  ].filter(Boolean);
  const href = `/schedule/${item.id}`;
  return (
    <a
      href={href}
      onClick={go(href)}
      data-edge={kindShown(item.kind, item.exercise)}
      // 003 FR-283: the kind's coloured edge, as on Today.
      className={`flex min-h-[72px] gap-3 px-3 py-3 ${kindEdge(kindShown(item.kind, item.exercise))}`}
    >
      {/* 003 FR-232: Today's time column, so "12:59 PM" stays on one line. NFR-220: it goes above
          the name on a narrow row. */}
      <div className="entry min-w-0 flex-1">
        <div className="entry-main">
          <div className="entry-time pt-0.5">
            <p className="font-mono text-title font-bold whitespace-nowrap tabular-nums">
              {hhmm ? (
                formatHHMM(hhmm)
              ) : (
                // 013 FR-1302: an as-needed medicine says so.
                <span className="font-sans">{item.asNeeded ? 'As needed' : 'Anytime'}</span>
              )}
            </p>
            {mine && (
              <p className="text-muted tabular-nums">
                you {formatHHMM(mine.hhmm)}
                {mine.dayShift === -1 && <span className="block font-sans">day before</span>}
                {mine.dayShift === 1 && <span className="block font-sans">next day</span>}
              </p>
            )}
          </div>
          <div className="entry-text">
            {/* FR-257 (D-025, D-027): the kind icon stays on the name's first line. IMP-168: a word is
            never cut to make room for it. NFR-220: nor for the arrow, which goes with the icon. */}
            <p className="flex flex-wrap items-start gap-x-2 gap-y-1">
              <span className="max-w-full flex-1 basis-0 text-title font-bold break-words">
                {item.name}
              </span>
              <span className="flex items-center gap-1">
                <KindTag kind={item.kind} exercise={item.exercise} />
                <span className="row-arrow text-muted">
                  <ChevronIcon />
                </span>
              </span>
            </p>
            {details.length > 0 && <p className="break-words text-muted">{details.join(' · ')}</p>}
          </div>
        </div>
      </div>
    </a>
  );
}
