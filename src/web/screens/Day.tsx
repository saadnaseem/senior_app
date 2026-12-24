import { kindEdge, kindShown } from '../components/KindTag';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayBody, LogEntry } from '../../shared/history';
import { timingText, type Dose } from '../../shared/today';
import { addDays, careDate, formatHHMM, utcToLocal } from '../../shared/tz';
import { ApiFailure, api, failedMessage, isFinal, messageOf, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Loading, Screen, Updating } from '../components/Screen';
import { logText, longDate, noticeTone, shortDate } from '../format';
import { realCareDate } from '../../shared/report';
import { useLive } from '../live';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { BpSheet, ReadingLines, Readings, TIME_COL, UrineSheet, ValueSheet } from './Readings';
import { Chip, SkipSheet, TimeSheet, UndoSheet } from './Today';
import { syncClock } from '../clock';

type Sheet =
  | { kind: 'skip'; dose: Dose }
  | { kind: 'undo'; dose: Dose }
  | { kind: 'time'; dose: Dose }
  | { kind: 'bp'; dose?: Dose }
  | { kind: 'urine' }
  | {
      kind: 'value';
      item: {
        itemId: string;
        name: string;
        unit: string | null;
        range?: [number | null, number | null] | null;
      };
      dose?: Dose;
    }
  | null;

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
  // NFR-211: what this day showed before, marked "Updating…" until the fresh answer lands.
  const [data, setData] = useState<DayBody | null>(
    () => shown<DayBody>(`/api/history/${date}`)?.data ?? null,
  );
  const [updating, setUpdating] = useState(() => !!shown(`/api/history/${date}`)?.stale);
  useShown('day', !!data); // NFR-213
  const [offset, setOffset] = useState(0);
  // FR-206: an action's error stays until the next action; a refresh only clears its own.
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // IMP-182: a day outside the chart cannot be tried again; the way on is back to History.
  const [unknown, setUnknown] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheet, openSheet] = useState<Sheet>(null);
  // 003 FR-206 (IMP-258): a failed save says so in its own sheet, which stays open.
  const [sheetError, setSheetError] = useState<string | null>(null);
  const sheetNow = useRef<Sheet>(null);
  const setSheet = (s: Sheet) => {
    sheetNow.current = s;
    setSheetError(null);
    openSheet(s);
  };
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const body = await api<DayBody>('GET', `/api/history/${date}`);
      setOffset(Date.parse(body.now) - Date.now());
      syncClock(body.now);
      setData(body);
      setUnknown(false);
      setLoadError(null);
    } catch (err) {
      setLoadError(messageOf(err));
      if (err instanceof ApiFailure && err.code === 'day_unknown') {
        setData(null);
        setUnknown(true);
      }
    } finally {
      setUpdating(false);
    }
  }, [date]);
  useEffect(() => {
    // Each day is its own screen (App keys it by date), so an earlier copy is never another day's.
    setNotice(null);
    void load();
  }, [load]);
  useLive(load);

  const now = Date.now() + offset;
  const zone = data?.timeZone ?? me.circle.timeZone;
  const today = careDate(now, zone);
  const key = (d: Dose) => `${d.itemId}|${d.at}`;
  const on = `on ${shortDate(date)}`;
  const go = (d: string) => navigate(d >= today ? '/' : `/history/${d}`);

  async function act(dose: Dose, fn: () => Promise<unknown>, done?: string) {
    const from = sheetNow.current;
    setBusy(key(dose));
    setNotice(null);
    setError(null);
    setSheetError(null);
    try {
      await fn();
      if (from === sheetNow.current) setSheet(null); // not one opened since
      if (done) setNotice(done);
    } catch (err) {
      const message = failedMessage(dose, err, me.member.id);
      if (from && from === sheetNow.current && !isFinal(err)) setSheetError(message);
      else {
        // T13b (live QA 2): the error is on the page, not hidden behind the sheet.
        setError(message);
        if (from === sheetNow.current) setSheet(null);
      }
    } finally {
      await load();
      setBusy(null);
    }
  }
  const mark = (dose: Dose, body: object) =>
    act(dose, () => api('POST', '/api/doses', { itemId: dose.itemId, at: dose.at, ...body }));
  // 004 FR-343: a reading moved to another day is not on this page, so say where it went.
  const savedOn = (day?: string) =>
    setNotice(day && day !== date ? `Saved on ${longDate(day)}. It is on that day's page.` : null);
  const undo = (dose: Dose) =>
    act(
      dose,
      () => api('POST', `/api/doses/${dose.record!.id}/undo`),
      `${dose.name} ${formatHHMM(dose.hhmm)} is open again.`,
    );
  const changeTime = (dose: Dose, givenAt: string) =>
    act(dose, async () => {
      // FR-216: one step on the server.
      if (dose.record) await api('POST', `/api/doses/${dose.record.id}/time`, { givenAt });
      else
        await api('POST', '/api/doses', {
          itemId: dose.itemId,
          at: dose.at,
          status: 'given',
          givenAt,
        });
    });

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
      {error && (
        <Message tone="error" reveal>
          {error}
        </Message>
      )}
      <Loading
        show={!data}
        error={loadError}
        onRetry={unknown ? () => navigate('/history') : () => void load()}
        retryLabel={unknown ? 'Back to History' : undefined}
      />
      {notice && (
        <Message tone={noticeTone(notice)} reveal>
          {notice}
        </Message>
      )}
      {data && !data.editable && <Message>Days more than 30 days ago are view only.</Message>}

      {data && data.doses.length === 0 && (
        <p className="mt-6 text-muted">Nothing was on the schedule this day.</p>
      )}
      {data && data.doses.length > 0 && (
        <ul className="-mx-3 mt-4 flex flex-col gap-3" aria-label="Doses this day">
          {data.doses.map((d) => (
            <li
              key={key(d)}
              data-edge={kindShown(d.kind, d.exercise)}
              className={`entry rounded-xl border border-line shadow-sm bg-surface px-3 py-3 ${kindEdge(kindShown(d.kind, d.exercise))}`}
            >
              <PastDoseRow
                dose={d}
                date={date}
                zone={zone}
                now={now}
                editable={data.editable}
                busy={busy === key(d)}
                onGiven={() =>
                  d.kind === 'bp'
                    ? setSheet({ kind: 'bp', dose: d })
                    : d.kind === 'custom' && d.unit
                      ? setSheet({
                          kind: 'value',
                          item: { itemId: d.itemId, name: d.name, unit: d.unit, range: d.range },
                          dose: d,
                        })
                      : setSheet({ kind: 'time', dose: d })
                }
                onSkip={() => setSheet({ kind: 'skip', dose: d })}
                // 008 FR-734 (IMP-188): a past day's record is always older than 5 minutes, so
                // Undo asks first, naming who recorded it and when (as 003 FR-258 on Today).
                onUndo={() => setSheet({ kind: 'undo', dose: d })}
                onChangeTime={() => setSheet({ kind: 'time', dose: d })}
              />
            </li>
          ))}
        </ul>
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
          onError={setError}
        />
      )}

      {data && <Log entries={data.log} date={date} zone={zone} />}

      {sheet?.kind === 'bp' && (
        <BpSheet
          title={sheet.dose ? `${sheet.dose.name} ${formatHHMM(sheet.dose.hhmm)}` : 'Add a reading'}
          zone={zone}
          date={date}
          now={now}
          dose={
            sheet.dose
              ? { itemId: sheet.dose.itemId, at: sheet.dose.at, hhmm: sheet.dose.hhmm }
              : undefined
          }
          onClose={() => setSheet(null)}
          onSaved={async (day) => {
            setSheet(null);
            savedOn(day);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'value' && (
        <ValueSheet
          title={
            sheet.dose
              ? `${sheet.dose.name} ${formatHHMM(sheet.dose.hhmm)}`
              : `Add ${sheet.item.name}`
          }
          item={sheet.item}
          zone={zone}
          date={date}
          now={now}
          dose={sheet.dose ? { itemId: sheet.dose.itemId, at: sheet.dose.at } : undefined}
          onClose={() => setSheet(null)}
          onSaved={async (day) => {
            setSheet(null);
            savedOn(day);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'urine' && (
        <UrineSheet
          zone={zone}
          date={date}
          now={now}
          onClose={() => setSheet(null)}
          onSaved={async (day) => {
            setSheet(null);
            savedOn(day);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'undo' && sheet.dose.record && (
        <UndoSheet
          dose={sheet.dose}
          zone={zone}
          mine={sheet.dose.record.byId === me.member.id}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
          error={sheetError}
          onUndo={() => void undo(sheet.dose)}
        />
      )}
      {sheet?.kind === 'skip' && (
        <SkipSheet
          dose={sheet.dose}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
          error={sheetError}
          onSkip={(reason) => void mark(sheet.dose, { status: 'skipped', reason })}
        />
      )}
      {sheet?.kind === 'time' && (
        <TimeSheet
          dad={dad}
          past
          failed={sheetError}
          dose={sheet.dose}
          zone={zone}
          date={date}
          now={now}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
          onSave={(iso) =>
            void (sheet.dose.record
              ? changeTime(sheet.dose, iso)
              : mark(sheet.dose, { status: 'given', givenAt: iso }))
          }
        />
      )}
    </Screen>
  );
}

function PastDoseRow({
  dose,
  date,
  zone,
  now,
  editable,
  busy,
  onGiven,
  onSkip,
  onUndo,
  onChangeTime,
}: {
  dose: Dose;
  date: string;
  zone: string;
  now: number;
  editable: boolean;
  busy: boolean;
  onGiven: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onChangeTime: () => void;
}) {
  const r = dose.record;
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const label = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  const late = r && careDate(r.at, zone) > date;
  const open = !r && Date.parse(dose.at) <= now;
  return (
    <div className="entry-main">
      <p
        className={`${TIME_COL} pt-0.5 font-mono text-title font-bold whitespace-nowrap tabular-nums`}
      >
        {formatHHMM(dose.hhmm)}
      </p>
      <div className="entry-text">
        <p className="text-title font-bold break-words">{dose.name}</p>
        {dose.doseText && <p className="break-words text-muted">{dose.doseText}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chip dose={dose} past />
          {r && (
            <span className="text-muted">
              {r.by} · {clock(r.givenAt ?? r.at)}
              {/* 003 FR-285: a time across midnight reads wrong without how late or early. */}
              {r.status === 'given' && timingText(dose.at, r.givenAt ?? r.at)}
            </span>
          )}
          {late && <span className="font-bold text-muted">Added later</span>}
        </p>
        {r?.reason && <p className="mt-1 break-words text-muted">“{r.reason}”</p>}
        {r?.reading && (
          <div className="mt-1">
            <ReadingLines text={r.reading} />
          </div>
        )}
        {editable && r && (
          <div className="mt-2 flex flex-wrap gap-3">
            <Button
              small
              variant="ghost"
              onClick={onUndo}
              pendingLabel={busy && 'Undoing…'}
              aria-label={`Undo ${label}`}
            >
              Undo
            </Button>
            {r.status === 'given' && !r.reading && (
              <Button
                small
                variant="ghost"
                onClick={onChangeTime}
                disabled={busy}
                aria-label={`Change time for ${label}`}
              >
                Change time
              </Button>
            )}
          </div>
        )}
        {editable && open && (
          <div className="mt-2 flex flex-wrap gap-3">
            <Button small onClick={onGiven} disabled={busy} aria-label={`Mark given: ${label}`}>
              {dose.kind === 'bp'
                ? 'Record reading'
                : dose.kind === 'custom'
                  ? dose.unit
                    ? `Enter ${dose.unit}`
                    : 'Mark done'
                  : 'Mark given'}
            </Button>
            <Button
              small
              variant="ghost"
              onClick={onSkip}
              disabled={busy}
              aria-label={`Skip ${label}`}
            >
              Skip
            </Button>
          </div>
        )}
      </div>
    </div>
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
