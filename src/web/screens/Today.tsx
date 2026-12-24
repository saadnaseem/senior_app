import { KindTag, kindEdge, kindShown } from '../components/KindTag';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  REASON_MAX,
  band,
  bandLabel,
  canGiveAll,
  doseState,
  isHighAlert,
  quickReasons,
  durationText,
  givenInstant,
  timingText,
  markTiming,
  offerOnTime,
  type Band,
  type Dose,
  withDose,
} from '../../shared/today';
import {
  addDays,
  careDate,
  formatHHMM,
  phoneZone,
  utcToLocal,
  viewerTime,
  zonesDiffer,
} from '../../shared/tz';
import type {
  AlertSettings,
  GiveAllResult,
  Schedule as ScheduleData,
  ScheduleItem,
  TodayBody,
} from '../../shared/types';
import { SUGAR_ITEM, isSugar } from '../../shared/measurements';
import { ApiFailure, api, failedMessage, isFinal, messageOf, peek, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { BandSkeleton, DateLineSkeleton, Loading, Screen, Updating } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import {
  AlertIcon,
  BellIcon,
  CheckIcon,
  ClockIcon,
  EmergencyIcon,
  PlusIcon,
  SkipIcon,
} from '../components/icons';
import { clearReadingNext, readingNext } from '../handoff';
import { latestOnly, useLive } from '../live';
import { confirmedState, pushState } from '../push';
import { AsNeededSection, AsNeededSheet, isPrn, type Prn } from './AsNeeded';
import { BpSheet, ReadingLines, Readings, TIME_COL, UrineSheet, ValueSheet } from './Readings';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { longDate, noticeTone } from '../format';
import { serverNow, syncClock } from '../clock';
import { KEYS, introAfterVisit, introVisible, readPref, writePref } from '../prefs';

/** Today's checklist: FR-201 – FR-213. */
/** 003 FR-258: undoing an entry older than this, or someone else's, asks first. */
const UNDO_ASK_MS = 5 * 60_000;
let lastAlertsOff = false;
let alertsChecked = false;

type TodaySheet =
  | { kind: 'skip'; dose: Dose }
  | { kind: 'time'; dose: Dose }
  | { kind: 'confirm'; dose: Dose }
  | { kind: 'check-reading'; dose: Dose }
  | { kind: 'undo'; dose: Dose }
  | { kind: 'given-at'; dose: Dose }
  | { kind: 'give-all'; at: string }
  | { kind: 'prn'; item: Prn }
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
  // FR-206: an action's error stays until the next action; a refresh only clears its own.
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [sheet, openSheet] = useState<TodaySheet>(null);
  // FR-206 (IMP-258): a failed save says so in its own sheet, which stays open with what was typed.
  const [sheetError, setSheetError] = useState<string | null>(null);
  const sheetNow = useRef<TodaySheet>(null);
  const setSheet = useCallback((s: TodaySheet) => {
    sheetNow.current = s;
    setSheetError(null);
    openSheet(s);
  }, []);
  /** Close the sheet a save came from, but not one opened since. */
  const closeSheet = (from: TodaySheet) => {
    if (from === sheetNow.current) setSheet(null);
  };
  /**
   * FR-206: where a failed save says so: in its sheet, or on the page when it has none, it was
   * closed meanwhile, or trying again cannot help (T13b, live QA 2: never behind a sheet).
   */
  const failed = (from: TodaySheet, err: unknown, message: string) => {
    if (from && from === sheetNow.current && !isFinal(err)) return setSheetError(message);
    setError(message);
    closeSheet(from);
  };
  // IMP-174: every request in flight, by row. One slot lost the first row's "Saving…" (and
  // opened its buttons again) when a second row was tapped before the first had answered.
  const [busy, setBusySet] = useState<ReadonlySet<string>>(() => new Set());
  const setBusy = (k: string, on: boolean) =>
    setBusySet((prev) => {
      const next = new Set(prev);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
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
  // FR-256 (IMP-094, IMP-253): the rows whose Given or Skip is being saved: they say "Saving…".
  const [saving, setSavingSet] = useState<ReadonlySet<string>>(() => new Set());
  const setSaving = (k: string, on: boolean) =>
    setSavingSet((prev) => {
      const next = new Set(prev);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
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
    const back = () => setError((e) => (e && /No connection/.test(e) ? null : e));
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);

  // 004 FR-346: a reading type just added from "Add new" opens its entry once Today has it.
  // Waits for the whole first screen (data), which the sheet reads.
  useEffect(() => {
    const id = readingNext();
    const item = id && data?.logs.find((l) => l.itemId === id);
    if (!item) return;
    clearReadingNext();
    setSheet({ kind: 'value', item });
  }, [data, setSheet]);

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
  /** FR-221: show the saved dose at once; the rest of the screen refreshes in the background. */
  // 003 FR-275 (D-030): a dose just marked given 15-59 minutes late offers "It was on time".
  const [onTimeFix, setOnTimeFix] = useState<Dose | null>(null);
  const show = (dose: Dose | null | undefined) => {
    if (dose?.itemId && dose.at) setData((prev) => (prev && withDose(prev, dose)) ?? prev);
    void load();
  };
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
  const key = (d: Dose) => `${d.itemId}|${d.at}`;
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
  const rank = (d: Dose) =>
    d.missed || d.record ? 2 : d.state === 'overdue' ? 0 : d.state === 'due' ? 1 : 2;
  const shownDoses = [...doses].sort((a, b) => rank(a) - rank(b));
  const lateFirst = lateDoses.some((d) => rank(d) < 2);
  const dateOf = (d: Dose) =>
    lateKeys.has(key(d)) && data?.yesterday ? data.yesterday.date : data!.date;
  const zone = data?.timeZone ?? me.circle.timeZone;
  const mine = phoneZone();
  const showMine = zonesDiffer(zone, mine, now);
  const dad = me.circle.recipientName;
  // 003 FR-276 (D-030): times with 2 or more open doses that can be given together, once due
  // (not well early, FR-218). The button sits on that time's first row.
  const slot = (at: string) => doses.filter((d) => d.at === at);
  const giveAllAt = new Set(
    [...new Set(doses.map((d) => d.at))].filter(
      (at) =>
        slot(at).filter(canGiveAll).length >= 2 &&
        markTiming(Date.parse(at), now)?.kind !== 'early',
    ),
  );
  const giveAllRow = new Set(
    [...giveAllAt].map((at) => key(shownDoses.find((d) => d.at === at && canGiveAll(d))!)),
  );

  async function giveAll(at: string, onTime: boolean) {
    const list = slot(at).filter(canGiveAll);
    const from = sheetNow.current;
    setSheetError(null);
    setBusy(`all|${at}`, true);
    setNotice(null);
    setError(null);
    setOnTimeFix(null);
    try {
      const r = await api<GiveAllResult>('POST', '/api/doses/all', {
        doses: list.map((d) => ({ itemId: d.itemId, at: d.at })),
        ...(onTime ? { givenAt: at } : {}),
      });
      closeSheet(from);
      setData((prev) => r.doses.reduce((p, d) => (p && withDose(p, d)) ?? p, prev));
      const mine = r.doses.filter((d) => !r.alreadyMarked.some((m) => m.itemId === d.itemId));
      setNotice(
        [
          mine.length ? `Marked given: ${mine.map((d) => d.name).join(', ')}.` : '',
          ...r.alreadyMarked.map(
            (m) =>
              `${m.by} already marked ${m.name} ${m.status === 'given' ? 'given' : 'skipped'}.`,
          ),
        ]
          .filter(Boolean)
          .join(' '),
      );
      void load();
    } catch (err) {
      failed(from, err, messageOf(err));
      void load();
    } finally {
      setBusy(`all|${at}`, false);
    }
  }

  async function record(
    dose: Dose,
    status: 'given' | 'skipped',
    extra: { reason?: string; givenAt?: string } = {},
  ) {
    const from = sheetNow.current;
    setSheetError(null);
    setBusy(key(dose), true);
    setSaving(key(dose), true);
    setNotice(null);
    setOnTimeFix(null);
    setError(null);
    try {
      const saved = await api<Dose>('POST', '/api/doses', {
        itemId: dose.itemId,
        at: dose.at,
        status,
        ...extra,
      });
      closeSheet(from);
      show(saved);
      const r = saved.record;
      setOnTimeFix(
        status === 'given' && !extra.givenAt && r && offerOnTime(saved.at, r.givenAt ?? r.at)
          ? saved
          : null,
      );
    } catch (err) {
      failed(from, err, failedMessage(dose, err, me.member.id));
      // FR-286: a save with no answer may have been recorded, so look before anyone tries again.
      if (isFinal(err) || (err instanceof ApiFailure && err.code === 'offline')) void load();
    } finally {
      setSaving(key(dose), false);
      setBusy(key(dose), false);
    }
  }

  async function undo(dose: Dose) {
    if (!dose.record) return;
    setBusy(key(dose), true);
    setError(null);
    try {
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/undo`);
      setNotice(`${dose.name} ${formatHHMM(dose.hhmm)} is open again.`);
      show(saved);
    } catch (err) {
      setError(failedMessage(dose, err, me.member.id));
      void load();
    } finally {
      setBusy(key(dose), false);
    }
  }

  // FR-406 / FR-407: alarm controls on a ringing dose.
  async function alarm(dose: Dose, action: 'snooze' | 'end') {
    setBusy(key(dose), true);
    setNotice(null);
    setError(null);
    try {
      await api('POST', `/api/alerts/${action}`, { itemId: dose.itemId, at: dose.at });
      if (action === 'end')
        setNotice(`Alarm off on this phone for ${dose.name}. It is still open.`);
      show(null);
    } catch (err) {
      setError(messageOf(err));
      void load();
    } finally {
      setBusy(key(dose), false);
    }
  }

  async function changeTime(dose: Dose, givenAt: string) {
    if (!dose.record) return;
    const from = sheetNow.current;
    setSheetError(null);
    setBusy(key(dose), true);
    setError(null);
    try {
      // FR-216: one step on the server, so a failure leaves the dose as it was.
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/time`, { givenAt });
      closeSheet(from);
      setOnTimeFix(null);
      show(saved);
    } catch (err) {
      failed(from, err, messageOf(err));
      void load();
    } finally {
      setBusy(key(dose), false);
    }
  }

  const row = (d: (typeof doses)[number]) => (
    <li
      key={key(d)}
      data-edge={kindShown(d.kind, d.exercise)}
      className={`entry rounded-xl border border-line shadow-sm px-3 py-3 ${kindEdge(kindShown(d.kind, d.exercise))} ${rowTint(d.state)}`}
    >
      <DoseRow
        dose={d}
        saving={saving.has(key(d))}
        zone={zone}
        mine={showMine ? viewerTime(dateOf(d), d.hhmm, zone, mine) : null}
        busy={busy.has(key(d))}
        now={now}
        onSnooze={() => void alarm(d, 'snooze')}
        onEnd={() => void alarm(d, 'end')}
        onGiven={() =>
          // FR-218: well early or late asks first; FR-258, FR-260: so does a dose that was
          // given and undone, or already given today at its earlier time.
          markTiming(Date.parse(d.at), now) || d.alsoGiven || d.undone?.status === 'given'
            ? setSheet({ kind: 'confirm', dose: d })
            : void record(d, 'given')
        }
        onReading={() =>
          // FR-262 (review finding 9): a reading well before its check's time asks first too.
          markTiming(Date.parse(d.at), now)?.kind === 'early'
            ? setSheet({ kind: 'check-reading', dose: d })
            : openReading(d)
        }
        onSkip={() => setSheet({ kind: 'skip', dose: d })}
        onUndo={() =>
          // FR-258: someone else's entry, or one older than 5 minutes, asks first.
          d.record &&
          (d.record.byId !== me.member.id || now - Date.parse(d.record.at) > UNDO_ASK_MS)
            ? setSheet({ kind: 'undo', dose: d })
            : void undo(d)
        }
        onChangeTime={() => setSheet({ kind: 'time', dose: d })}
      />
      {giveAllRow.has(key(d)) && (
        <Button
          small
          variant="ghost"
          className="mt-3"
          disabled={busy.size > 0}
          onClick={() => setSheet({ kind: 'give-all', at: d.at })}
        >
          <CheckIcon />
          Give all {formatHHMM(d.hhmm)} ({slot(d.at).filter(canGiveAll).length})
        </Button>
      )}
    </li>
  );

  const openReading = (d: Dose) =>
    d.kind === 'custom'
      ? setSheet({
          kind: 'value',
          item: {
            itemId: d.itemId,
            name: d.name,
            unit: d.unit ?? null,
            range: d.range,
          },
          dose: d,
        })
      : setSheet({ kind: 'bp', dose: d });

  // 004 FR-343: a reading saved on an earlier day is not on Today, so say where it went.
  const savedOn = (day?: string) => {
    setError(null);
    setNotice(
      day && data && day !== data.date
        ? `Saved on ${longDate(day)}. It is in History.`
        : // T13b (live QA 7): the new entry is further down, out of view; say it was saved.
          'Saved. It is in the readings further down.',
    );
  };

  // 003 FR-282: a dose overdue or due now (today's or last night's) goes above the reading
  // buttons, so its Given is on the first screen at every text size (FR-264).
  // T13b (live QA 4): a name with a long word, or a long name, takes the whole row rather than
  // being cut mid-word in half a row.
  const wide = (name: string) => name.length > 22 || name.split(/\s+/).some((w) => w.length > 12);
  const needsNow = lateFirst || shownDoses.some((d) => rank(d) < 2);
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
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h1 className="max-w-full text-title font-extrabold tracking-tight break-words">{dad}</h1>
          {/* 015 FR-1501 (D-041): in the name's row, so the doses stay high on the screen;
              under it where both do not fit (NFR-220). */}
          <a
            href="/emergency"
            className="inline-flex min-h-12 max-w-full flex-wrap items-center gap-x-1.5 rounded-xl border-2 border-accent-text px-2 font-bold text-accent-text"
            onClick={(e) => {
              e.preventDefault();
              navigate('/emergency');
            }}
          >
            <EmergencyIcon />
            Emergency info
          </a>
        </div>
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
      {error && (
        <Message tone="error" reveal>
          {error}
        </Message>
      )}
      <Loading show={!data} error={loadError} onRetry={() => void load()} />
      {notice && (
        <Message tone={noticeTone(notice)} reveal>
          {notice}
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
            onClick={() => void changeTime(onTimeFix, onTimeFix.at)}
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

      {sheet?.kind === 'value' && (
        <ValueSheet
          title={
            sheet.dose
              ? `${sheet.dose.name} ${formatHHMM(sheet.dose.hhmm)}`
              : `Add ${sheet.item.name}`
          }
          item={sheet.item}
          zone={zone}
          date={sheet.dose ? dateOf(sheet.dose) : data!.date}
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

      {sheet?.kind === 'bp' && (
        <BpSheet
          title={sheet.dose ? `${sheet.dose.name} ${formatHHMM(sheet.dose.hhmm)}` : 'Add a reading'}
          zone={zone}
          date={sheet.dose ? dateOf(sheet.dose) : data!.date}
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
      {sheet?.kind === 'urine' && (
        <UrineSheet
          zone={zone}
          date={data!.date}
          now={now}
          onClose={() => setSheet(null)}
          onSaved={async (day) => {
            setSheet(null);
            savedOn(day);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'confirm' && (
        <ConfirmGivenSheet
          dose={sheet.dose}
          now={now}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          error={sheetError}
          onGiven={() => void record(sheet.dose, 'given')}
          onOnTime={() => void record(sheet.dose, 'given', { givenAt: sheet.dose.at })}
          onPickTime={() => setSheet({ kind: 'given-at', dose: sheet.dose })}
        />
      )}
      {sheet?.kind === 'check-reading' && (
        <ConfirmGivenSheet
          dose={sheet.dose}
          now={now}
          reading
          pending={false}
          onClose={() => setSheet(null)}
          onGiven={() => openReading(sheet.dose)}
          onPickTime={() => {}}
        />
      )}
      {sheet?.kind === 'undo' && sheet.dose.record && (
        <UndoSheet
          dose={sheet.dose}
          zone={zone}
          mine={sheet.dose.record.byId === me.member.id}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          onUndo={() => {
            const d = sheet.dose;
            setSheet(null);
            void undo(d);
          }}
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
            setNotice(text);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'give-all' && (
        <GiveAllSheet
          doses={slot(sheet.at)}
          now={now}
          pending={busy.has(`all|${sheet.at}`)}
          onClose={() => setSheet(null)}
          error={sheetError}
          onGive={(onTime) => void giveAll(sheet.at, onTime)}
        />
      )}
      {sheet?.kind === 'given-at' && (
        <TimeSheet
          dad={dad}
          dose={sheet.dose}
          zone={zone}
          date={dateOf(sheet.dose)}
          now={now}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          failed={sheetError}
          onSave={(iso) => void record(sheet.dose, 'given', { givenAt: iso })}
        />
      )}
      {sheet?.kind === 'skip' && (
        <SkipSheet
          dose={sheet.dose}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          error={sheetError}
          onSkip={(reason) => void record(sheet.dose, 'skipped', { reason })}
        />
      )}
      {sheet?.kind === 'time' && (
        <TimeSheet
          dad={dad}
          dose={sheet.dose}
          zone={zone}
          date={dateOf(sheet.dose)}
          now={now}
          pending={busy.has(key(sheet.dose))}
          onClose={() => setSheet(null)}
          failed={sheetError}
          onSave={(iso) => void changeTime(sheet.dose, iso)}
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

/** FR-251, FR-283 (owner 2026-12-14): the card's colour says its state: red overdue, amber due now,
 * pale blue later, white once given or skipped. */
function rowTint(state: Dose['state']): string {
  if (state === 'overdue') return 'bg-over-tint';
  if (state === 'due') return 'bg-due-tint';
  return state === 'later' ? 'bg-later-tint' : 'bg-surface';
}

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

/**
 * 003 FR-251 (improvements IMP-057): every state has its own icon and word, so the chips differ
 * without colour: check Given, bell Due now, warning Overdue, clock Later, crossed circle Skipped.
 */
export function Chip({ dose, past = false }: { dose: Dose; past?: boolean }) {
  switch (dose.state) {
    case 'given':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-done-tint px-2 font-bold text-done-text">
          {/* FR-262: a check or an Other item is done, not given. */}
          <CheckIcon /> {dose.kind === 'bp' || dose.kind === 'custom' ? 'Done' : 'Given'}
        </span>
      );
    case 'skipped':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-muted px-2 font-bold text-muted">
          <SkipIcon /> Skipped
        </span>
      );
    case 'overdue':
      return (
        // FR-251 (owner 2026-12-14): solid red, on a red-tinted row: the row is the alarm now.
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-over px-2 font-bold text-white">
          <AlertIcon /> {past ? 'Not marked' : 'Overdue'}
        </span>
      );
    case 'due':
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg bg-due-tint px-2 font-bold text-due-text">
          <BellIcon /> Due now
        </span>
      );
    default:
      return (
        <span className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-accent-text/40 px-2 font-bold text-accent-text">
          <ClockIcon /> Later
        </span>
      );
  }
}

/** FR-256 (IMP-253): neutral until the server answers: green is earned (DESIGN.md). */
function SavingChip() {
  return (
    <span
      role="status"
      className="chip inline-flex items-center gap-1.5 rounded-lg border-2 border-muted bg-surface px-2 font-bold text-muted"
    >
      <ClockIcon /> Saving…
    </span>
  );
}

function DoseRow({
  dose,
  saving = false,
  zone,
  mine,
  busy,
  now,
  onSnooze,
  onEnd,
  onGiven,
  onReading,
  onSkip,
  onUndo,
  onChangeTime,
}: {
  dose: Dose;
  saving?: boolean;
  zone: string;
  mine: { hhmm: string; dayShift: -1 | 0 | 1 } | null;
  busy: boolean;
  now: number;
  onSnooze: () => void;
  onEnd: () => void;
  onGiven: () => void;
  onReading: () => void;
  onSkip: () => void;
  onUndo: () => void;
  onChangeTime: () => void;
}) {
  const r = dose.record;
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const label = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  // FR-259: a dose missed yesterday no longer rings; it waits to be marked.
  const ringing = !r && !dose.missed && (dose.state === 'due' || dose.state === 'overdue');
  const snoozed =
    ringing && dose.snooze && Date.parse(dose.snooze.until) > now ? dose.snooze : null;
  return (
    <div>
      <div className="entry-main">
        <div className={`${TIME_COL} pt-0.5`}>
          <p className="font-mono text-title font-bold whitespace-nowrap tabular-nums">
            {formatHHMM(dose.hhmm)}
          </p>
          {mine && (
            // 003 FR-267: the body font, so "you 9:00 PM" fits on one line in the time column.
            <p className="text-muted tabular-nums">
              you {formatHHMM(mine.hhmm)}
              {mine.dayShift !== 0 && (
                <span className="block font-sans">
                  {mine.dayShift < 0 ? 'day before' : 'next day'}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="entry-text">
          {/* FR-257 (D-025, D-027): the kind icon stays on the name's first line. IMP-168: a word
              is never cut to make room for it; when the longest word and the icon do not fit on
              one line the icon goes under the name. */}
          <p className="flex flex-wrap items-start gap-x-2 gap-y-1">
            <span className="max-w-full flex-1 basis-0 text-title font-bold break-words">
              {dose.name}
            </span>
            <KindTag kind={dose.kind} exercise={dose.exercise} />
          </p>
          {dose.doseText && <p className="break-words text-muted">{dose.doseText}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {saving && !r ? <SavingChip /> : <Chip dose={dose} past={dose.missed} />}
            {r && (
              <span className="text-muted">
                {r.by} · {clock(r.givenAt ?? r.at)}
                {/* 003 FR-218 (audit 2026-12-10): given far from its time says so. */}
                {r.status === 'given' && timingText(dose.at, r.givenAt ?? r.at)}
              </span>
            )}
          </p>
          {r && dose.movedTo && (
            // 002 FR-139 (D-029): the moved time is this same dose, never a second one today.
            <p className="mt-1 text-muted" data-moved>
              {dose.movedTo.name !== dose.name ? `Now ${dose.movedTo.name}, at` : 'Time changed to'}{' '}
              {formatHHMM(dose.movedTo.hhmm)} from today. This{' '}
              {r.status === 'skipped' ? 'skip' : 'dose'} counts for {formatHHMM(dose.movedTo.hhmm)}{' '}
              today.
            </p>
          )}
          {dose.movedFrom && (
            // 002 FR-139 (IMP-285): one dose, moved here while it was open.
            <p className="mt-1 text-muted" data-moved-from>
              Moved from {formatHHMM(dose.movedFrom.hhmm)}.
            </p>
          )}
          {snoozed && (
            <p className="mt-1 flex items-center gap-1.5 font-bold text-muted">
              <ClockIcon /> Snoozed by {snoozed.by} until {clock(snoozed.until)}
            </p>
          )}
          {ringing && dose.muted && (
            <p className="mt-1 font-bold text-muted">Alarm off on this phone</p>
          )}
          {r?.reason && <p className="mt-1 break-words text-muted">“{r.reason}”</p>}
          {r?.reading && (
            <div className="mt-1">
              <ReadingLines text={r.reading} />
            </div>
          )}
        </div>
      </div>
      {/* T13b (live QA 1, 3): the amber notes use the row's full width, like the buttons, so they
          are a line or two, not ten, and the Given below stays on the first screen. */}
      {!r && dose.undone && (
        // FR-258 (review finding 1): it was marked and undone; say so before anyone gives it.
        // Daily review 2026-12-10 (003 FR-258): an amber box, so it cannot be read as a caption.
        <p
          className="mt-2 flex items-start gap-1.5 rounded-xl border-l-[6px] border-due bg-due-tint px-3 py-2.5 font-bold text-due-text"
          data-undone
        >
          <span className="mt-0.5 shrink-0">
            <AlertIcon />
          </span>
          <span>
            {dose.undone.undoneBy === dose.undone.by
              ? `${dose.undone.by} marked this ${dose.undone.status} at ${clock(dose.undone.givenAt ?? dose.undone.at)}, then undid it at ${clock(dose.undone.undoneAt)}.`
              : `${dose.undone.by} marked this ${dose.undone.status} at ${clock(dose.undone.givenAt ?? dose.undone.at)}; ${dose.undone.undoneBy} undid it at ${clock(dose.undone.undoneAt)}.`}{' '}
            Check before giving.
          </span>
        </p>
      )}
      {!r && dose.alsoGiven && (
        // FR-260 (review finding 5): moved to a new time after it was already given today.
        <p
          className="mt-2 flex items-start gap-1.5 rounded-xl border-l-[6px] border-due bg-due-tint px-3 py-2.5 font-bold text-due-text"
          data-also-given
        >
          <span className="mt-0.5 shrink-0">
            <AlertIcon />
          </span>
          <span>
            Already given today at{' '}
            {dose.alsoGiven.givenAt
              ? clock(dose.alsoGiven.givenAt)
              : formatHHMM(dose.alsoGiven.hhmm)}{' '}
            by {dose.alsoGiven.by} (the {formatHHMM(dose.alsoGiven.hhmm)} dose, before its time
            changed).
          </span>
        </p>
      )}
      {/* FR-264: the buttons use the row's full width, so Given, Skip, Snooze and End take two
          lines, not four. */}
      {saving ? null : r ? (
        // Daily review 2026-12-10 (003 FR-271): Undo sits at the far end, away from Change time.
        <div className="mt-2 flex flex-wrap gap-x-6 gap-y-3">
          {r.status === 'given' && !r.reading && (
            <Button
              small
              variant="ghost"
              className="min-w-28"
              onClick={onChangeTime}
              disabled={busy}
              aria-label={`Change time for ${label}`}
            >
              Change time
            </Button>
          )}
          <Button
            small
            variant="ghost"
            className="ml-auto min-w-28"
            onClick={onUndo}
            pendingLabel={busy && 'Undoing…'}
            aria-label={`Undo ${label}`}
          >
            Undo
          </Button>
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-3">
          {dose.kind === 'bp' || (dose.kind === 'custom' && dose.unit) ? (
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onReading}
              disabled={busy}
              aria-label={
                dose.kind === 'bp' ? `Record reading: ${label}` : `Enter ${dose.unit}: ${label}`
              }
            >
              {dose.kind === 'bp' ? 'Record reading' : `Enter ${dose.unit}`}
            </Button>
          ) : dose.kind === 'custom' ? (
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onGiven}
              pendingLabel={busy && 'Saving…'}
              aria-label={`Done: ${label}`}
            >
              <CheckIcon />
              Done
            </Button>
          ) : (
            // 003 FR-265: a dose not due yet gets an outlined Given, so the solid button means "now".
            <Button
              small
              className="min-w-28"
              variant={dose.state === 'later' ? 'ghost' : undefined}
              onClick={onGiven}
              pendingLabel={busy && 'Saving…'}
              aria-label={`Given: ${label}`}
            >
              <CheckIcon />
              Given
            </Button>
          )}
          <Button
            small
            className="min-w-28"
            variant="ghost"
            onClick={onSkip}
            disabled={busy}
            aria-label={`Skip ${label}`}
          >
            Skip
          </Button>
          {ringing && !snoozed && (
            <Button
              small
              className="min-w-28"
              variant="ghost"
              onClick={onSnooze}
              disabled={busy}
              aria-label={`Snooze ${label} for 10 minutes`}
            >
              Snooze 10 min
            </Button>
          )}
          {ringing && !dose.muted && (
            <Button
              small
              className="min-w-28"
              variant="ghost"
              onClick={onEnd}
              disabled={busy}
              aria-label={`End alarm on this phone: ${label}`}
            >
              End alarm
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * 003 FR-218: a dose well early or late asks first. FR-258 / FR-260: so does one marked given and
 * undone, or already given today at its earlier time; the sheet says who and when. FR-262: a
 * reading for a check well before its time asks the same way (`reading`).
 */
export function ConfirmGivenSheet({
  dose,
  now,
  pending,
  reading = false,
  error,
  onClose,
  onGiven,
  onOnTime,
  onPickTime,
}: {
  dose: Dose;
  now: number;
  pending: boolean;
  reading?: boolean;
  /** FR-206: the save failed; said here, and the sheet stays. */
  error?: string | null;
  onClose: () => void;
  onGiven: () => void;
  /** 003 FR-275: record it at the dose's own time. */
  onOnTime?: () => void;
  onPickTime: () => void;
}) {
  const { me } = useSession();
  const zone = me.circle.timeZone;
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const t = markTiming(Date.parse(dose.at), now);
  const what = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  const early = t?.kind === 'early';
  const late = t?.kind === 'late' && !reading;
  const also = reading ? null : dose.alsoGiven;
  const undone = !reading && dose.undone?.status === 'given' ? dose.undone : null;
  const title = also
    ? `${dose.name} was already given today`
    : undone
      ? `${what} was marked given, then undone`
      : early
        ? `${what} is not due for ${durationText(t!.minutes)}`
        : `${what} was due ${durationText(t?.minutes ?? 0)} ago`;
  // FR-218 (IMP-266): marking any dose well early starts on Cancel, so a stray tap or Enter gives
  // nothing. FR-273 (IMP-136): a high-alert one also names its last dose.
  const cancelFirst = early && !reading;
  const careful = cancelFirst && isHighAlert(dose);
  const last = dose.lastGiven;
  const lastText = last
    ? `Last given by ${last.by} at ${clock(last.at)}${
        utcToLocal(last.at, zone).date === utcToLocal(now, zone).date ? ' today' : ' yesterday'
      }.`
    : 'Not given today or yesterday.';
  const cancel = (
    <Button
      variant={cancelFirst ? 'primary' : 'ghost'}
      className={cancelFirst ? 'mt-6' : 'mt-3'}
      onClick={onClose}
      data-autofocus={cancelFirst || undefined}
    >
      Cancel
    </Button>
  );
  return (
    <Sheet title={title} onClose={onClose}>
      {also && (
        <p className="mt-2">
          {also.by} gave it at {also.givenAt ? clock(also.givenAt) : formatHHMM(also.hhmm)}, as the{' '}
          {formatHHMM(also.hhmm)} dose, before its time changed. Mark it given again only if{' '}
          {me.circle.recipientName} has really had a second dose.
        </p>
      )}
      {undone &&
        // T13b (live QA 9): names on a family are unique (001), so "you" is never someone else.
        (undone.by === me.member.name && undone.undoneBy === me.member.name ? (
          <p className="mt-2">
            You marked it given at {clock(undone.givenAt ?? undone.at)} and undid it at{' '}
            {clock(undone.undoneAt)}. Give it only if it was not given then.
          </p>
        ) : (
          <p className="mt-2">
            {undone.by === me.member.name ? 'You' : undone.by} marked it given at{' '}
            {clock(undone.givenAt ?? undone.at)}, and{' '}
            {undone.undoneBy === me.member.name ? 'you' : undone.undoneBy} undid it at{' '}
            {clock(undone.undoneAt)}. Check with them that it was not given before you give it.
          </p>
        ))}
      {(early || late) && (
        <p className="mt-2">
          {also || undone
            ? early
              ? `It is also not due for ${durationText(t!.minutes)}.`
              : `It was due ${durationText(t!.minutes)} ago; if it was given earlier, pick the time.`
            : early
              ? reading
                ? 'Check this is the right check before you record it now.'
                : 'Check this is the right dose before you mark it given now.'
              : 'If it was given earlier, pick the time it was given so the chart is right.'}
        </p>
      )}
      {careful && (
        <Message tone="warning">
          <p className="font-bold">{dose.name} is a high-alert medicine.</p>
          <p className="mt-1">{lastText}</p>
          {dose.doseText && <p className="mt-1">Dose: {dose.doseText}</p>}
        </Message>
      )}
      <SheetError text={error} />
      {cancelFirst && cancel}
      <Button
        variant={cancelFirst ? 'ghost' : 'primary'}
        className={cancelFirst ? 'mt-3' : 'mt-6'}
        onClick={onGiven}
        pendingLabel={pending && 'Saving…'}
      >
        {reading
          ? 'Yes, record it now'
          : also
            ? 'Yes, a second dose'
            : early || undone
              ? 'Yes, given now'
              : 'Given just now'}
      </Button>
      {late && onOnTime && (
        // 003 FR-275 (D-030): Now / On time / Pick a time.
        <Button variant="ghost" className="mt-3" onClick={onOnTime} disabled={pending}>
          Given on time ({formatHHMM(dose.hhmm)})
        </Button>
      )}
      {late && (
        <Button variant="ghost" className="mt-3" onClick={onPickTime}>
          Pick the time it was given
        </Button>
      )}
      {!cancelFirst && cancel}
    </Sheet>
  );
}

/**
 * 003 FR-276 (D-030): Give all for one time. Lists each dose that will be marked, and those to
 * mark one by one (insulin, readings, numbers, doses given before), so nothing is given blind.
 */
export function GiveAllSheet({
  doses,
  now,
  pending,
  error,
  onClose,
  onGive,
}: {
  doses: Dose[];
  now: number;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onGive: (onTime: boolean) => void;
}) {
  const all = doses.filter(canGiveAll);
  const apart = doses.filter((d) => !d.record && !canGiveAll(d));
  const time = formatHHMM(all[0]?.hhmm ?? doses[0]!.hhmm);
  const late = offerOnTime(doses[0]!.at, new Date(now).toISOString());
  return (
    <Sheet title={`Give all ${time}?`} onClose={onClose}>
      <p className="mt-2">Each one is marked given now, with its own Undo.</p>
      <ul className="mt-3 space-y-2" aria-label={`Doses at ${time}`}>
        {all.map((d) => (
          <li key={d.itemId} className="rounded-xl border-2 border-line px-4 py-3">
            <span className="font-bold">{d.name}</span>
            {d.doseText && <span className="block text-muted">{d.doseText}</span>}
          </li>
        ))}
      </ul>
      {apart.length > 0 && (
        <>
          <p className="mt-4 font-bold">Mark these one by one</p>
          <ul className="mt-1 list-disc pl-6">
            {apart.map((d) => (
              <li key={d.itemId}>{d.name}</li>
            ))}
          </ul>
        </>
      )}
      <SheetError text={error} />
      <Button className="mt-6" onClick={() => onGive(false)} pendingLabel={pending && 'Saving…'}>
        Yes, all given now
      </Button>
      {late && (
        <Button variant="ghost" className="mt-3" disabled={pending} onClick={() => onGive(true)}>
          All given on time ({time})
        </Button>
      )}
      <Button variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/**
 * FR-258 (review finding 1): undoing someone else's entry, or one older than 5 minutes, names
 * who and when and asks first, because the dose opens again for everyone.
 */
export function UndoSheet({
  dose,
  zone,
  mine,
  pending,
  error,
  onClose,
  onUndo,
}: {
  dose: Dose;
  zone: string;
  mine: boolean;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onUndo: () => void;
}) {
  const r = dose.record!;
  const what = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  const when = formatHHMM(utcToLocal(r.givenAt ?? r.at, zone).hhmm);
  const marked =
    r.status === 'skipped'
      ? 'skipped'
      : dose.kind === 'bp' || dose.kind === 'custom'
        ? 'done'
        : 'given';
  return (
    <Sheet title={mine ? `Undo ${what}?` : `Undo ${r.by}'s entry?`} onClose={onClose}>
      <p className="mt-2">
        {mine ? 'You' : r.by} marked {what} {marked} at {when}. Undoing opens it again for everyone,
        and its alerts start again if it is late.
        {r.reading ? ' Its reading is removed too.' : ''}
      </p>
      <SheetError text={error} />
      <Button
        variant="danger"
        className="mt-6"
        onClick={onUndo}
        pendingLabel={pending && 'Undoing…'}
      >
        Yes, undo it
      </Button>
      <Button data-autofocus variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-206 (IMP-258): why the save failed, in the sheet it came from. */
function SheetError({ text }: { text?: string | null }) {
  return text ? (
    <Message tone="error" reveal>
      {text}
    </Message>
  ) : null;
}

export function SkipSheet({
  dose,
  pending,
  error,
  onClose,
  onSkip,
}: {
  dose: Dose;
  pending: boolean;
  error?: string | null;
  onClose: () => void;
  onSkip: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const { me } = useSession();
  return (
    <Sheet title={`Skip ${dose.name} ${formatHHMM(dose.hhmm)}?`} onClose={onClose}>
      <p className="mt-2 text-muted">It will show as not given, with your name and the reason.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {quickReasons(me.circle.recipientName).map((q) => (
          <Button
            key={q}
            small
            variant="ghost"
            onClick={() => setReason(q)}
            aria-pressed={reason === q}
          >
            {q}
          </Button>
        ))}
      </div>
      <Field
        label="Reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        limit={REASON_MAX}
      />
      {/* FR-204 (IMP-128): a skip always says why. */}
      {!reason.trim() && (
        <p className="mt-2 text-muted" data-skip-hint>
          Pick or type a reason to skip.
        </p>
      )}
      <SheetError text={error} />
      <Button
        className="mt-6"
        disabled={!reason.trim()}
        onClick={() => onSkip(reason.trim())}
        pendingLabel={pending && 'Saving…'}
      >
        Skip this dose
      </Button>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/**
 * 003 FR-211, FR-216: pick the time a dose was given. FR-284, FR-285 (IMP-252): the day that time
 * falls on is worked out by the rule the server uses, and named before it is saved.
 */
export function TimeSheet({
  dad,
  past = false,
  dose,
  zone,
  date,
  now,
  pending,
  failed,
  onClose,
  onSave,
}: {
  dad: string;
  dose: Dose;
  zone: string;
  /** The dose's own care day. */
  date: string;
  now: number;
  pending: boolean;
  onClose: () => void;
  onSave: (iso: string) => void;
  /** FR-206: the save failed; said here, and the picked time stays. */
  failed?: string | null;
  /** A History day (008): starts at the dose's own time; Today starts at now. */
  past?: boolean;
}) {
  const current = dose.record?.givenAt ?? (past ? dose.at : new Date(now).toISOString());
  const [hhmm, setHhmm] = useState(utcToLocal(current, zone).hhmm);
  // FR-289: what is wrong with the time itself, tied to its field.
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const picked = hhmm ? givenInstant(dose.at, date, hhmm, zone, now) : { error: 'Pick a time.' };
  return (
    <Sheet title={`When was ${dose.name} given?`} onClose={onClose}>
      <p id="given-day" className="mt-2 text-muted" aria-live="polite">
        {dad}'s time
        {picked.at !== undefined && `, ${dayWords(picked.date, utcToLocal(now, zone).date)}`}.
        {picked.at !== undefined && picked.date !== date && (
          <span className="block font-bold text-ink">
            {picked.date > date
              ? 'This is after midnight, the day after the dose.'
              : 'This is the evening before the dose.'}
          </span>
        )}
      </p>
      <label className="mt-5 block font-bold" htmlFor="given-at">
        Given at
      </label>
      <input
        id="given-at"
        type="time"
        value={hhmm}
        onChange={(e) => {
          setHhmm(e.target.value);
          setError(null); // FR-219
        }}
        ref={input}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'given-error given-day' : 'given-day'}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
      />
      {error && (
        <Message tone="error" id="given-error">
          {error}
        </Message>
      )}
      {!error && <SheetError text={failed} />}
      <Button
        className="mt-6"
        pendingLabel={pending && 'Saving…'}
        onClick={() => {
          if (picked.at !== undefined) return onSave(picked.at);
          setError(picked.error);
          input.current?.focus(); // FR-250
        }}
      >
        Save time
      </Button>
      {Date.parse(dose.at) <= now && dose.record?.givenAt !== dose.at && (
        // 003 FR-275 (D-030): one tap for "it was given at its time".
        <Button variant="ghost" className="mt-4" disabled={pending} onClick={() => onSave(dose.at)}>
          On time ({formatHHMM(dose.hhmm)})
        </Button>
      )}
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** FR-285: "today, Wednesday, December 23", "yesterday, …", or the date alone. */
function dayWords(day: string, today: string): string {
  const near = day === today ? 'today, ' : day === addDays(today, -1) ? 'yesterday, ' : '';
  return near + longDate(day);
}

/** "Karachi" for Asia/Karachi, "Los Angeles" for America/Los_Angeles. */
function placeName(zone: string): string {
  return (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');
}
