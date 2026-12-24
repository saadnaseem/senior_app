import { useEffect, useMemo, useRef, useState } from 'react';
import {
  band,
  bandLabel,
  doseKey as key,
  doseRank,
  doseState,
  giveAllDoses,
  giveAllRows,
  givenAsks,
  markTiming,
  undoAsks,
  type Band,
  type Dose,
  withDose,
} from '../../shared/today';
import {
  careDate,
  formatHHMM,
  phoneZone,
  utcToLocal,
  viewerTime,
  zonesDiffer,
} from '../../shared/tz';
import type {
  AlertSettings,
  Schedule as ScheduleData,
  ScheduleItem,
  TodayBody,
} from '../../shared/types';
import { SUGAR_ITEM, isSugar } from '../../shared/measurements';
import { NO_CONNECTION, api, messageOf, peek, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { BandSkeleton, DateLineSkeleton, Loading, Screen, Updating } from '../components/Screen';
import { AlertIcon, CheckIcon, ClockIcon, PlusIcon } from '../components/icons';
import { DoseCard, DoseRow, rowTint } from '../components/dose/DoseRow';
import { DoseSheets, type DoseSheet } from '../components/dose/DoseSheets';
import { ReadingSheets, readingFor, type ReadingSheet } from '../components/dose/ReadingSheets';
import { ConfirmGivenSheet, GiveAllSheet } from '../components/dose/sheets';
import { useDoseActions } from '../components/dose/useDoseActions';
import { clearReadingNext, readingNext } from '../handoff';
import { latestOnly, useLive } from '../live';
import { confirmedState, pushState } from '../push';
import { AsNeededSection, AsNeededSheet, isPrn, type Prn } from './AsNeeded';
import { Readings } from './Readings';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { longDate } from '../format';
import { serverNow, syncClock } from '../clock';
import { KEYS, introAfterVisit, introVisible, readPref, writePref } from '../prefs';

/** Today's checklist: FR-201 – FR-213. */
let lastAlertsOff = false;
let alertsChecked = false;

type TodaySheet =
  | DoseSheet
  | ReadingSheet
  | { kind: 'confirm'; dose: Dose }
  | { kind: 'check-reading'; dose: Dose }
  | { kind: 'give-all'; at: string }
  | { kind: 'prn'; item: Prn };

export function Today() {
  useTitle('Today');
  const { me } = useSession();
  // FR-222: draw the last answer at once (or the one started at launch), then refresh.
  // NFR-211: also an out-of-date copy, marked "Updating…" until the fresh one lands.
  const [answer, setData] = useState<TodayBody | null>(
    () => shown<TodayBody>('/api/today')?.data ?? null,
  );
  // NFR-212 (IMP-099): the doses wait for the "alerts off" check (at most 800 ms), so the amber
  // card arrives with them instead of pushing them down after.
  const [alertsKnown, setAlertsKnown] = useState(() => alertsChecked);
  const data = alertsKnown ? answer : null;
  const [updating, setUpdating] = useState(() => !!shown('/api/today')?.stale);
  useShown('today', !!data); // NFR-213
  const [offset, setOffset] = useState(() => serverNow() - Date.now()); // server minus phone clock
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  // FR-221: when refreshes overlap, only the newest one is shown.
  const load = useMemo(
    () =>
      latestOnly(
        () => api<TodayBody>('GET', '/api/today'),
        (body) => {
          setOffset(Date.parse(body.now) - Date.now());
          syncClock(body.now);
          setData(body);
          setUpdating(false);
          setLoadError(null);
        },
        (err) => {
          setUpdating(false);
          setLoadError(messageOf(err));
        },
      ),
    [],
  );
  const actions = useDoseActions<TodaySheet>({
    apply: (dose) => setData((prev) => (prev && withDose(prev, dose)) ?? prev),
    load,
  });
  const { sheet, sheetError, setSheet, setError, setNotice, busy, setBusy, record, onTimeFix } =
    actions;
  /** 004 FR-341: open Blood sugar, adding the anytime item first if there is none. */
  async function logSugar() {
    setBusy('sugar', true);
    setError(null);
    try {
      const sched = await api<ScheduleData>('GET', '/api/schedule');
      const found = sched.items.find((i) => i.kind === 'custom' && isSugar(i));
      const item =
        found ??
        (await api<ScheduleItem>('POST', '/api/schedule', {
          kind: 'custom',
          name: SUGAR_ITEM.name,
          unit: SUGAR_ITEM.unit,
          range: SUGAR_ITEM.range,
          times: [],
          doseText: '',
          usualBy: '',
        }));
      setSheet({
        kind: 'value',
        item: { itemId: item.id, name: item.name, unit: item.unit ?? null, range: item.range },
      });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy('sugar', false);
    }
  }
  // NFR-212: what this phone found last time, so a return visit does not jump when it is known.
  const [alertsOff, setAlertsOff] = useState(lastAlertsOff);
  // 003 FR-252: "How this works" for a member's first visits on this phone.
  const introKey = KEYS.intro(me.member.id);
  const [intro, setIntro] = useState(() => introVisible(readPref(introKey)));
  const counted = useRef(false);
  useEffect(() => {
    if (counted.current) return;
    counted.current = true;
    writePref(introKey, introAfterVisit(readPref(introKey)));
  }, [introKey]);
  useEffect(() => {
    const known = () => {
      alertsChecked = true;
      setAlertsKnown(true);
    };
    const cap = setTimeout(known, 800);
    void (async () => {
      try {
        type Settings = Pick<AlertSettings, 'push'>;
        // NFR-212: the answer started at launch, if it has landed, so the doses do not wait.
        const s =
          peek<Settings>('/api/alerts/settings') ??
          (await api<Settings>('GET', '/api/alerts/settings'));
        const p = await pushState();
        lastAlertsOff = Boolean(s.push.publicKey) && (p === 'off' || p === 'needs-home-screen');
        setAlertsOff(lastAlertsOff);
      } catch {
        // Not worth an error on the main screen.
      } finally {
        clearTimeout(cap);
        known();
      }
      // 007 FR-613 (IMP-255): then ask the server; a phone it does not have counts as off.
      if ((await pushState()) === 'on' && (await confirmedState()) === 'off') {
        lastAlertsOff = true;
        setAlertsOff(true);
      }
    })().catch(() => {});
    return () => clearTimeout(cap);
  }, []);

  // T13b (live QA 19): a "No connection" error goes once the connection is back.
  useEffect(() => {
    const back = () => setError((e) => (e?.includes(NO_CONNECTION) ? null : e));
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [setError]);

  // 004 FR-346: a reading type just added from "Add new" opens its entry once Today has it.
  // Waits for the whole first screen (data), which the sheet reads.
  useEffect(() => {
    const id = readingNext();
    const item = id && data?.logs.find((l) => l.itemId === id);
    if (!item) return;
    clearReadingNext();
    setSheet({ kind: 'value', item });
  }, [data, setSheet]);

  useEffect(() => {
    // FR-222: the answer fetched at launch, a moment ago, needs no second fetch. It may have
    // landed after the first draw (state still empty), so show it here rather than wait.
    const fresh = peek<TodayBody>('/api/today', 3_000);
    if (!fresh) {
      void load();
      return;
    }
    setData((prev) => prev ?? fresh);
    setOffset(Date.parse(fresh.now) - Date.now());
    syncClock(fresh.now);
  }, [load]);
  useLive(load);
  // Due turns overdue on its own: re-evaluate states every 20 s.
  useEffect(() => {
    const t = window.setInterval(() => setTick((n) => n + 1), 20_000);
    return () => window.clearInterval(t);
  }, []);
  // FR-214: a safety refetch every minute while visible (a live socket can die without notice),
  // and straight away when Dad's care day rolls over.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [load]);
  const careDay = careDate(Date.now() + offset, me.circle.timeZone);
  useEffect(() => {
    if (data && data.date !== careDay) void load();
  }, [data, careDay, load]);

  const now = Date.now() + offset;
  void tick;
  const live = (list: Dose[]) =>
    list.map((d) => ({ ...d, state: doseState(Date.parse(d.at), d.record, now) }));
  const doses = live(data?.doses ?? []);
  // FR-217: still open from yesterday (inside the alert window), counted in the band. FR-259
  // (owner 2026-12-14): yesterday's never-marked doses are left off Today; History has them.
  const lateDoses = live((data?.yesterday?.doses ?? []).filter((d) => !d.missed));
  const lateKeys = new Set(lateDoses.map(key));
  const status = data ? band(doses, lateDoses) : null;
  // FR-264 (review finding 3): what needs doing now (overdue, then due) leads the list, then the
  // rest in time order; yesterday's section leads only while one of its doses still rings.
  const shownDoses = [...doses].sort((a, b) => doseRank(a) - doseRank(b));
  const lateFirst = lateDoses.some((d) => doseRank(d) < 2);
  const dateOf = (d: Dose) =>
    lateKeys.has(key(d)) && data?.yesterday ? data.yesterday.date : data!.date;
  const zone = data?.timeZone ?? me.circle.timeZone;
  const mine = phoneZone();
  const showMine = zonesDiffer(zone, mine, now);
  const dad = me.circle.recipientName;
  // 003 FR-276 (D-030): "Give all" sits on the first row of each time that can have it.
  const giveAll = giveAllRows(shownDoses, now);

  const row = (d: Dose) => (
    <DoseCard key={key(d)} dose={d} tint={rowTint(d.state)}>
      <DoseRow
        dose={d}
        saving={actions.saving.has(key(d))}
        zone={zone}
        mine={showMine ? viewerTime(dateOf(d), d.hhmm, zone, mine) : null}
        busy={busy.has(key(d))}
        now={now}
        onSnooze={() => void actions.alarm(d, 'snooze')}
        onEnd={() => void actions.alarm(d, 'end')}
        onGiven={() =>
          givenAsks(d, now) ? setSheet({ kind: 'confirm', dose: d }) : void record(d, 'given')
        }
        onReading={() =>
          // FR-262 (review finding 9): a reading well before its check's time asks first too.
          setSheet(
            markTiming(Date.parse(d.at), now)?.kind === 'early'
              ? { kind: 'check-reading', dose: d }
              : readingFor(d),
          )
        }
        onSkip={() => setSheet({ kind: 'skip', dose: d })}
        onUndo={() =>
          d.record && undoAsks(d.record, me.member.id, now)
            ? setSheet({ kind: 'undo', dose: d })
            : void actions.undo(d)
        }
        onChangeTime={() => setSheet({ kind: 'time', dose: d })}
      />
      {giveAll.has(key(d)) && (
        <Button
          small
          variant="ghost"
          className="mt-3"
          disabled={busy.size > 0}
          onClick={() => setSheet({ kind: 'give-all', at: d.at })}
        >
          <CheckIcon />
          Give all {formatHHMM(d.hhmm)} ({giveAllDoses(doses, d.at).length})
        </Button>
      )}
    </DoseCard>
  );

  // 004 FR-343: a reading saved on an earlier day is not on Today, so say where it went.
  const savedOn = (day?: string) => {
    setError(null);
    setNotice({
      tone: 'info',
      text:
        day && data && day !== data.date
          ? `Saved on ${longDate(day)}. It is in History.`
          : // T13b (live QA 7): the new entry is further down, out of view; say it was saved.
            'Saved. It is in the readings further down.',
    });
  };

  // 003 FR-282: a dose overdue or due now (today's or last night's) goes above the reading
  // buttons, so its Given is on the first screen at every text size (FR-264).
  // T13b (live QA 4): a name with a long word, or a long name, takes the whole row rather than
  // being cut mid-word in half a row.
  const wide = (name: string) => name.length > 22 || name.split(/\s+/).some((w) => w.length > 12);
  const needsNow = lateFirst || shownDoses.some((d) => doseRank(d) < 2);
  const readingGrid = data && (
    // 003 FR-254, FR-282 (D-032): one tap to log a reading, straight after opening Today.
    <section className="mt-5" aria-labelledby="quick-h">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 id="quick-h" className="text-title font-bold">
          Log a reading
        </h2>
        {/* 004 FR-346: any other reading for Dad, added like a Schedule item. */}
        <Button
          small
          variant="ghost"
          className="min-h-14"
          aria-label="Add new reading type"
          onClick={() => navigate('/readings/new')}
        >
          <PlusIcon />
          Add new
        </Button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button
          small
          variant="ghost"
          className="min-h-14 w-full px-2! text-center leading-tight hyphens-auto [overflow-wrap:normal]"
          onClick={() => setSheet({ kind: 'bp' })}
        >
          Blood pressure
        </Button>
        <Button
          small
          variant="ghost"
          className="min-h-14 w-full px-2! text-center leading-tight hyphens-auto [overflow-wrap:normal]"
          onClick={() => setSheet({ kind: 'urine' })}
        >
          Urine
        </Button>
        {!data.logs.some(isSugar) && (
          // 004 FR-341 (audits 2026-12-10): blood sugar can be logged with nothing scheduled.
          // The first tap adds an anytime "Blood sugar" item (mg/dL, 20 to 600), as the
          // Schedule shortcut would (012 FR-1113), then opens its entry.
          <Button
            small
            variant="ghost"
            className="min-h-14 w-full px-2! text-center leading-tight hyphens-auto [overflow-wrap:normal]"
            pendingLabel={busy.has('sugar') && 'Opening…'}
            onClick={() => void logSugar()}
          >
            Blood sugar
          </Button>
        )}
        {data.logs
          // Review of FR-282: a medicine (as needed now or before) is never a reading.
          .filter((l) => !isPrn(l) && !l.medicine)
          .map((l) => (
            <Button
              key={l.itemId}
              small
              variant="ghost"
              className={`min-h-14 w-full px-2! text-center leading-tight hyphens-auto break-words ${wide(l.name) ? 'col-span-2' : ''}`}
              onClick={() => setSheet({ kind: 'value', item: l })}
            >
              <span className="min-w-0 break-words">{l.name}</span>
            </Button>
          ))}
      </div>
    </section>
  );

  return (
    <Screen tabs="today">
      {/* FR-207 (owner 2026-12-14): no red band (the overdue row is red instead) and no
          "Nothing due yet" band (the rows say it). */}
      {!status ? (
        <BandSkeleton />
      ) : (
        bandShown(status) && <StatusBand band={status} label={bandLabel(dad)} />
      )}
      {/* 003 FR-282: a tight header, so Log a reading and the doses sit high on the screen. */}
      <header className="mt-4">
        <h1 className="text-title font-extrabold tracking-tight">{dad}</h1>
        {data ? (
          <p className="text-muted">
            {/* 003 FR-223 (IMP-072): Dad's own clock and place, so every phone agrees on "now". */}
            {longDate(data.date)} · {formatHHMM(utcToLocal(now, zone).hhmm)} in {placeName(zone)}
          </p>
        ) : (
          <DateLineSkeleton />
        )}
      </header>
      <Updating show={updating} />
      {loadError && <Message tone="error">{loadError}</Message>}
      {actions.error && (
        <Message tone="error" reveal>
          {actions.error}
        </Message>
      )}
      <Loading show={!data} error={loadError} onRetry={() => void load()} />
      {actions.notice && (
        <Message tone={actions.notice.tone} reveal>
          {actions.notice.text}
        </Message>
      )}
      {onTimeFix?.record && (
        // 003 FR-275 (D-030): Given marked at once; one tap puts it at the dose's own time.
        <Message tone="success" reveal>
          <span>
            {onTimeFix.name} marked {onTimeFix.kind === 'custom' ? 'done' : 'given'} at{' '}
            {formatHHMM(utcToLocal(onTimeFix.record.givenAt ?? onTimeFix.record.at, zone).hhmm)}.
          </span>{' '}
          <Button
            small
            variant="ghost"
            className="mt-2"
            pendingLabel={busy.has(key(onTimeFix)) && 'Saving…'}
            onClick={() => void actions.changeTime(onTimeFix, onTimeFix.at)}
          >
            It was on time: {formatHHMM(onTimeFix.hhmm)}
          </Button>
        </Message>
      )}
      {!needsNow && readingGrid}

      {/* FR-264, FR-282: the doses come next, so Given is in reach on opening. */}
      {lateFirst && (
        <section className="mt-6" aria-labelledby="late-h">
          <h2 id="late-h" className="text-title font-bold">
            Still open from yesterday
          </h2>
          <p className="mt-1 text-muted">Marking these records them on yesterday's chart.</p>
          <ul className="-mx-3 mt-2 flex flex-col gap-3" aria-label="Doses from yesterday">
            {lateDoses.map(row)}
          </ul>
        </section>
      )}

      {doses.length > 0 && (
        <ul className="-mx-3 mt-4 flex flex-col gap-3" aria-label="Today's doses">
          {shownDoses.map(row)}
        </ul>
      )}

      {!lateFirst && lateDoses.length > 0 && (
        <section className="mt-6" aria-labelledby="late-h">
          <h2 id="late-h" className="text-title font-bold">
            Still open from yesterday
          </h2>
          <p className="mt-1 text-muted">Marking these records them on yesterday's chart.</p>
          <ul className="-mx-3 mt-2 flex flex-col gap-3" aria-label="Doses from yesterday">
            {lateDoses.map(row)}
          </ul>
        </section>
      )}

      {/* FR-264, FR-282: while a dose needs doing now, it comes before the reading buttons. */}
      {needsNow && readingGrid}

      {alertsOff && (
        // 007 FR-613 (IMP-077): the same amber card as the Alerts screen. FR-263 (owner
        // 2026-12-14): the "Nobody will be alerted" card is not on Today; Alerts says it (FR-612).
        <Message tone="warning">
          <p className="font-bold">Alerts are off on this phone.</p>
          {/* Daily review 2026-12-10 (003 FR-263): the same filled 48px button as Alerts. */}
          <Button small className="mt-3" onClick={() => navigate('/alerts')}>
            Turn on alerts
          </Button>
        </Message>
      )}

      {intro && data && (
        <HowThisWorks
          dad={dad}
          onDismiss={() => {
            writePref(introKey, 'dismissed');
            setIntro(false);
          }}
        />
      )}

      {data && (
        // 013 FR-1303 (D-031): as-needed medicines, after the doses.
        <AsNeededSection
          items={data.logs.filter(isPrn)}
          zone={zone}
          date={data.date}
          now={now}
          onGive={(item) => setSheet({ kind: 'prn', item })}
        />
      )}

      {data && doses.length === 0 && !data.logs.some(isPrn) && (
        <section className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-5">
          <h2 className="text-title font-bold">Nothing on the schedule yet</h2>
          <p className="mt-2 text-muted">
            Add {dad}'s insulin, medicines and blood pressure checks, and they will show here each
            day.
          </p>
          <Button className="mt-5" onClick={() => navigate('/schedule')}>
            Set up the schedule
          </Button>
        </section>
      )}

      {data && (
        <Readings
          bp={data.bp}
          urine={data.urine}
          urineTotalMl={data.urineTotalMl}
          logs={data.logs}
          zone={zone}
          date={data.date}
          now={now}
          onAddBp={() => setSheet({ kind: 'bp' })}
          onAddUrine={() => setSheet({ kind: 'urine' })}
          onAddCustom={(l) => setSheet({ kind: 'value', item: l })}
          onChanged={load}
          onError={setError}
          addButtons={false}
          hideEmpty
        />
      )}

      <DoseSheets
        actions={actions}
        sheet={sheet}
        zone={zone}
        dateOf={dateOf}
        now={now}
        onClose={() => setSheet(null)}
      />
      <ReadingSheets
        sheet={sheet}
        zone={zone}
        dateOf={(dose) => (dose ? dateOf(dose) : data!.date)}
        now={now}
        onClose={() => setSheet(null)}
        onSaved={async (day) => {
          setSheet(null);
          savedOn(day);
          await load();
        }}
      />
      {sheet?.kind === 'confirm' && (
        <ConfirmGivenSheet
          dose={sheet.dose}
          now={now}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          error={sheetError}
          onGiven={() => void record(sheet.dose, 'given')}
          onOnTime={() => void record(sheet.dose, 'given', { givenAt: sheet.dose.at })}
          onPickTime={() => setSheet({ kind: 'time', dose: sheet.dose })}
        />
      )}
      {sheet?.kind === 'check-reading' && (
        <ConfirmGivenSheet
          dose={sheet.dose}
          now={now}
          reading
          pending={false}
          onClose={() => setSheet(null)}
          onGiven={() => setSheet(readingFor(sheet.dose))}
          onPickTime={() => {}}
        />
      )}
      {sheet?.kind === 'prn' && (
        <AsNeededSheet
          dad={dad}
          item={sheet.item}
          zone={zone}
          date={data!.date}
          now={now}
          onClose={() => setSheet(null)}
          onSaved={async (text) => {
            setSheet(null);
            setNotice({ tone: 'success', text });
            await load();
          }}
        />
      )}
      {sheet?.kind === 'give-all' && (
        <GiveAllSheet
          doses={doses.filter((d) => d.at === sheet.at)}
          now={now}
          pending={busy.has(`all|${sheet.at}`)}
          onClose={() => setSheet(null)}
          error={sheetError}
          onGive={(onTime) => void actions.giveAll(doses, sheet.at, onTime)}
        />
      )}
    </Screen>
  );
}

/** 003 FR-252 (improvements IMP-030): a short, dismissible card for new members. */
function HowThisWorks({ dad, onDismiss }: { dad: string; onDismiss: () => void }) {
  return (
    <section
      aria-labelledby="intro-h"
      className="mt-6 rounded-xl border-2 border-line bg-surface px-5 py-4"
    >
      <h2 id="intro-h" className="text-title font-bold">
        How this works
      </h2>
      {/* Paragraphs, not a list: Today's lists are the doses and readings. */}
      <p className="mt-2">
        Tap <span className="font-bold">Given</span> when {dad} has had a dose, or{' '}
        <span className="font-bold">Skip</span> and say why.
      </p>
      <p className="mt-1.5">
        Tapped the wrong one? <span className="font-bold">Undo</span> opens it again.
      </p>
      <p className="mt-1.5">Everyone in the family sees the change at once, with your name.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button small variant="ghost" onClick={onDismiss}>
          Got it
        </Button>
        <Button small variant="ghost" onClick={() => navigate('/help')}>
          Read Help
        </Button>
      </div>
    </section>
  );
}

/** FR-207 (owner 2026-12-14): the band is left out while a dose is overdue and on "Nothing due yet". */
const bandShown = (b: Band) => b.tone !== 'overdue' && b.headline !== 'Nothing due yet';

const BAND_STYLE: Record<Band['tone'], string> = {
  overdue: 'bg-over text-white',
  due: 'bg-due text-[#14201b]',
  done: 'bg-done text-white',
  neutral: 'bg-surface text-ink border-b-2 border-ink',
};

function StatusBand({ band, label }: { band: Band; label: string }) {
  return (
    <section
      aria-live="polite"
      aria-label={label}
      className={`band -mx-5 -mt-6 flex items-start gap-3 px-5 pt-6 pb-5 transition-colors duration-200 motion-reduce:transition-none ${BAND_STYLE[band.tone]}`}
    >
      <span className="mt-1">
        {band.tone === 'done' ? (
          <CheckIcon />
        ) : band.tone === 'due' || band.tone === 'neutral' ? (
          <ClockIcon />
        ) : (
          <AlertIcon />
        )}
      </span>
      <div className="min-w-0">
        <p className="band-headline text-band font-extrabold break-words">{band.headline}</p>
        {/* FR-269: last night's open doses, apart from today's. */}
        {band.lastNight && (
          <p className="mt-1 font-bold" data-band-last-night>
            {band.lastNight}
          </p>
        )}
        {band.detail && <p className="mt-1 font-bold">{band.detail}</p>}
        {/* FR-259: yesterday's never-marked doses, on their own line. */}
        {band.note && (
          <p className="mt-2 font-bold" data-band-note>
            {band.note}
          </p>
        )}
      </div>
    </section>
  );
}

/** "Karachi" for Asia/Karachi, "Los Angeles" for America/Los_Angeles. */
function placeName(zone: string): string {
  return (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');
}
