import { KindTag } from '../components/KindTag';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  REASON_MAX,
  band,
  bandLabel,
  doseState,
  quickReasons,
  durationText,
  markTiming,
  type Band,
  type Dose,
  withDose,
} from '../../shared/today';
import {
  careDate,
  formatHHMM,
  localToUtc,
  phoneZone,
  utcToLocal,
  viewerTime,
  zonesDiffer,
} from '../../shared/tz';
import type { TodayBody } from '../../shared/types';
import { ApiFailure, api, failedMessage, messageOf, peek, shown } from '../api';
import { useShown } from '../perf';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Message } from '../components/Message';
import { BandSkeleton, DateLineSkeleton, Loading, Screen, Updating } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { AlertIcon, BellIcon, CheckIcon, ClockIcon, PlusIcon, SkipIcon } from '../components/icons';
import { latestOnly, useLive } from '../live';
import { pushState } from '../push';
import { BpSheet, ReadingLines, Readings, TIME_COL, UrineSheet, ValueSheet } from './Readings';
import { navigate, useTitle } from '../router';
import { useSession } from '../session';
import { longDate } from '../format';
import { serverNow, syncClock } from '../clock';
import { KEYS, introAfterVisit, introVisible, readPref, writePref } from '../prefs';

/** Today's checklist: FR-201 – FR-213. */
let lastAlertsOff = false;
let alertsChecked = false;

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
  const [sheet, setSheet] = useState<
    | { kind: 'skip'; dose: Dose }
    | { kind: 'time'; dose: Dose }
    | { kind: 'confirm'; dose: Dose }
    | { kind: 'given-at'; dose: Dose }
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
    | null
  >(null);
  const [busy, setBusy] = useState<string | null>(null);
  // FR-256 (IMP-094): the tap being saved, drawn on its row before the server answers.
  const [saving, setSaving] = useState<{
    key: string;
    status: 'given' | 'skipped';
    reason: string | null;
  } | null>(null);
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
        type Settings = { push: { publicKey: string | null } };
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
    })();
    return () => clearTimeout(cap);
  }, []);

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
  // FR-217: still open from yesterday (inside the alert window), counted in the band.
  const lateDoses = live(data?.yesterday?.doses ?? []);
  const lateKeys = new Set(lateDoses.map(key));
  const status = data ? band(doses, lateDoses) : null;
  const dateOf = (d: Dose) =>
    lateKeys.has(key(d)) && data?.yesterday ? data.yesterday.date : data!.date;
  const zone = data?.timeZone ?? me.circle.timeZone;
  const mine = phoneZone();
  const showMine = zonesDiffer(zone, mine, now);
  const dad = me.circle.recipientName;

  async function record(
    dose: Dose,
    status: 'given' | 'skipped',
    extra: { reason?: string; givenAt?: string } = {},
  ) {
    setBusy(key(dose));
    setSaving({ key: key(dose), status, reason: extra.reason ?? null });
    setNotice(null);
    setError(null);
    try {
      const saved = await api<Dose>('POST', '/api/doses', {
        itemId: dose.itemId,
        at: dose.at,
        status,
        ...extra,
      });
      setSheet(null);
      show(saved);
    } catch (err) {
      setError(failedMessage(dose, err));
      if (err instanceof ApiFailure && err.code === 'dose_taken') {
        setSheet(null);
        void load();
      }
    } finally {
      setSaving(null);
      setBusy(null);
    }
  }

  async function undo(dose: Dose) {
    if (!dose.record) return;
    setBusy(key(dose));
    setError(null);
    try {
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/undo`);
      setNotice(`${dose.name} ${formatHHMM(dose.hhmm)} is open again.`);
      show(saved);
    } catch (err) {
      setError(failedMessage(dose, err));
      void load();
    } finally {
      setBusy(null);
    }
  }

  // FR-406 / FR-407: alarm controls on a ringing dose.
  async function alarm(dose: Dose, action: 'snooze' | 'end') {
    setBusy(key(dose));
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
      setBusy(null);
    }
  }

  async function changeTime(dose: Dose, givenAt: string) {
    if (!dose.record) return;
    setBusy(key(dose));
    setError(null);
    try {
      // FR-216: one step on the server, so a failure leaves the dose as it was.
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/time`, { givenAt });
      setSheet(null);
      show(saved);
    } catch (err) {
      setError(messageOf(err));
      void load();
    } finally {
      setBusy(null);
    }
  }

  const row = (d: (typeof doses)[number]) => (
    <li
      key={key(d)}
      className={`border-b border-line px-5 py-3 ${d.state === 'later' ? 'bg-later-tint' : 'bg-surface'}`}
    >
      <DoseRow
        dose={pendingDose(d, saving)}
        saving={saving?.key === key(d)}
        zone={zone}
        mine={showMine ? viewerTime(dateOf(d), d.hhmm, zone, mine) : null}
        busy={busy === key(d)}
        now={now}
        onSnooze={() => void alarm(d, 'snooze')}
        onEnd={() => void alarm(d, 'end')}
        onGiven={() =>
          // FR-218: well early or late asks first.
          markTiming(Date.parse(d.at), now)
            ? setSheet({ kind: 'confirm', dose: d })
            : void record(d, 'given')
        }
        onReading={() =>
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
            : setSheet({ kind: 'bp', dose: d })
        }
        onSkip={() => setSheet({ kind: 'skip', dose: d })}
        onUndo={() => void undo(d)}
        onChangeTime={() => setSheet({ kind: 'time', dose: d })}
      />
    </li>
  );

  return (
    <Screen tabs="today">
      {status ? <StatusBand band={status} label={bandLabel(dad)} /> : <BandSkeleton />}
      <header className="mt-6">
        <h1 className="text-heading font-extrabold tracking-tight">{dad}</h1>
        {data ? (
          <p className="mt-1 text-muted">
            {/* 003 FR-223 (IMP-072): Dad's own clock and place, so every phone agrees on "now". */}
            {longDate(data.date)} · {formatHHMM(utcToLocal(now, zone).hhmm)} in {placeName(zone)}
          </p>
        ) : (
          <DateLineSkeleton />
        )}
      </header>
      <Updating show={updating} />
      {loadError && <Message tone="error">{loadError}</Message>}
      {error && <Message tone="error">{error}</Message>}
      <Loading show={!data} error={loadError} onRetry={() => void load()} />
      {notice && <Message tone="success">{notice}</Message>}
      {alertsOff && (
        // 007 FR-613 (IMP-077): the same amber card as the Alerts screen.
        <Message tone="warning">
          <span className="font-bold">Alerts are off on this phone.</span>{' '}
          {/* IMP-027: a 48px tap target like every other control (DESIGN.md). */}
          <a
            href="/alerts"
            className="inline-flex min-h-12 items-center font-bold text-due-text underline"
            onClick={(e) => {
              e.preventDefault();
              navigate('/alerts');
            }}
          >
            Turn on alerts
          </a>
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

      {data && doses.length === 0 && (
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
        // 003 FR-254 (IMP-081): readings without scrolling past every dose.
        <section className="mt-5" aria-labelledby="quick-h">
          <h2 id="quick-h" className="font-bold">
            Log a reading
          </h2>
          <div className="mt-2 flex flex-wrap gap-3">
            <Button
              small
              variant="ghost"
              className="min-h-14"
              onClick={() => setSheet({ kind: 'bp' })}
            >
              <PlusIcon />
              Blood pressure
            </Button>
            <Button
              small
              variant="ghost"
              className="min-h-14"
              onClick={() => setSheet({ kind: 'urine' })}
            >
              <PlusIcon />
              Urine
            </Button>
            {data.logs.map((l) => (
              <Button
                key={l.itemId}
                small
                variant="ghost"
                className="min-h-14 max-w-full"
                onClick={() => setSheet({ kind: 'value', item: l })}
              >
                <PlusIcon />
                <span className="min-w-0 break-words">{l.name}</span>
              </Button>
            ))}
          </div>
        </section>
      )}

      {lateDoses.length > 0 && (
        <section className="mt-6" aria-labelledby="late-h">
          <h2 id="late-h" className="text-title font-bold">
            Still open from yesterday
          </h2>
          <p className="mt-1 text-muted">Marking these records them on yesterday's chart.</p>
          <ul className="-mx-5 mt-2 border-t border-line" aria-label="Doses from yesterday">
            {lateDoses.map(row)}
          </ul>
        </section>
      )}

      {doses.length > 0 && (
        <ul className="-mx-5 mt-4 border-t border-line" aria-label="Today's doses">
          {doses.map(row)}
        </ul>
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
          onSaved={async () => {
            setSheet(null);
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
          onSaved={async () => {
            setSheet(null);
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
          onSaved={async () => {
            setSheet(null);
            await load();
          }}
        />
      )}
      {sheet?.kind === 'confirm' && (
        <ConfirmGivenSheet
          dose={sheet.dose}
          now={now}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
          onGiven={() => void record(sheet.dose, 'given')}
          onPickTime={() => setSheet({ kind: 'given-at', dose: sheet.dose })}
        />
      )}
      {sheet?.kind === 'given-at' && (
        <TimeSheet
          dad={dad}
          dose={sheet.dose}
          zone={zone}
          date={dateOf(sheet.dose)}
          now={now}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
          onSave={(iso) => void record(sheet.dose, 'given', { givenAt: iso })}
        />
      )}
      {sheet?.kind === 'skip' && (
        <SkipSheet
          dose={sheet.dose}
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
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
          pending={busy === key(sheet.dose)}
          onClose={() => setSheet(null)}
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
      className={`-mx-5 -mt-6 flex items-start gap-3 px-5 pt-6 pb-5 transition-colors duration-200 motion-reduce:transition-none ${BAND_STYLE[band.tone]}`}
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
        <p className="text-band font-extrabold break-words">{band.headline}</p>
        {band.detail && <p className="mt-1 font-bold">{band.detail}</p>}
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
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-done-tint px-2 font-bold text-done-text">
          <CheckIcon /> Given
        </span>
      );
    case 'skipped':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-muted px-2 font-bold text-muted">
          <SkipIcon /> Skipped
        </span>
      );
    case 'overdue':
      return (
        // FR-251 (IMP-086): outlined, so the solid red band stays the main alarm.
        <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-over-text bg-surface px-2 font-bold text-over-text">
          <AlertIcon /> {past ? 'Not marked' : 'Overdue'}
        </span>
      );
    case 'due':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-due-tint px-2 font-bold text-due-text">
          <BellIcon /> Due now
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border-2 border-accent-text/40 px-2 font-bold text-accent-text">
          <ClockIcon /> Later
        </span>
      );
  }
}

/** FR-256: the row as it will be once the tap is saved; the band is not changed by this. */
function pendingDose(
  d: Dose,
  saving: { key: string; status: 'given' | 'skipped'; reason: string | null } | null,
): Dose {
  if (!saving || saving.key !== `${d.itemId}|${d.at}` || d.record) return d;
  return {
    ...d,
    state: saving.status,
    record: {
      id: '',
      status: saving.status,
      by: '',
      at: new Date().toISOString(),
      givenAt: null,
      reason: saving.reason,
    },
  };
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
  const ringing = !r && (dose.state === 'due' || dose.state === 'overdue');
  const snoozed =
    ringing && dose.snooze && Date.parse(dose.snooze.until) > now ? dose.snooze : null;
  return (
    <div className="flex gap-4">
      <div className={`${TIME_COL} pt-0.5`}>
        <p className="font-mono text-title font-bold whitespace-nowrap tabular-nums">
          {formatHHMM(dose.hhmm)}
        </p>
        {mine && (
          <p className="font-mono text-muted tabular-nums">
            you {formatHHMM(mine.hhmm)}
            {mine.dayShift !== 0 && (
              <span className="block font-sans">
                {mine.dayShift < 0 ? 'day before' : 'next day'}
              </span>
            )}
          </p>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {/* FR-257 (D-025): the kind tag beside the name; it wraps under a long name. */}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-title font-bold break-words">{dose.name}</span>
          <KindTag kind={dose.kind} exercise={dose.exercise} />
        </p>
        {dose.doseText && <p className="break-words text-muted">{dose.doseText}</p>}
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <Chip dose={dose} />
          {saving ? (
            <span className="font-bold text-muted" role="status">
              Saving…
            </span>
          ) : (
            r && (
              <span className="text-muted">
                {r.by} · {clock(r.givenAt ?? r.at)}
              </span>
            )
          )}
        </p>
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
        {saving ? null : r ? (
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
        ) : (
          <div className="mt-2 flex flex-wrap gap-3">
            {dose.kind === 'bp' || (dose.kind === 'custom' && dose.unit) ? (
              <Button
                small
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
                onClick={onGiven}
                pendingLabel={busy && 'Saving…'}
                aria-label={`Done: ${label}`}
              >
                <CheckIcon />
                Done
              </Button>
            ) : (
              <Button
                small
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
    </div>
  );
}

/** 003 FR-218: a dose marked well before or after its time. */
export function ConfirmGivenSheet({
  dose,
  now,
  pending,
  onClose,
  onGiven,
  onPickTime,
}: {
  dose: Dose;
  now: number;
  pending: boolean;
  onClose: () => void;
  onGiven: () => void;
  onPickTime: () => void;
}) {
  const t = markTiming(Date.parse(dose.at), now);
  const what = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  const early = t?.kind === 'early';
  return (
    <Sheet
      title={
        early
          ? `${what} is not due for ${durationText(t!.minutes)}`
          : `${what} was due ${durationText(t?.minutes ?? 0)} ago`
      }
      onClose={onClose}
    >
      <p className="mt-2">
        {early
          ? 'Check this is the right dose before you mark it given now.'
          : 'If it was given earlier, pick the time it was given so the chart is right.'}
      </p>
      <Button className="mt-6" onClick={onGiven} pendingLabel={pending && 'Saving…'}>
        {early ? 'Yes, given now' : 'Given just now'}
      </Button>
      {!early && (
        <Button variant="ghost" className="mt-3" onClick={onPickTime}>
          Pick the time it was given
        </Button>
      )}
      <Button variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

export function SkipSheet({
  dose,
  pending,
  onClose,
  onSkip,
}: {
  dose: Dose;
  pending: boolean;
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
        label="Reason (optional)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        limit={REASON_MAX}
      />
      <Button className="mt-6" onClick={() => onSkip(reason)} pendingLabel={pending && 'Saving…'}>
        Skip this dose
      </Button>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

export function TimeSheet({
  dad,
  dayText = 'today',
  dose,
  zone,
  date,
  now,
  pending,
  onClose,
  onSave,
}: {
  dad: string;
  dose: Dose;
  zone: string;
  date: string;
  now: number;
  pending: boolean;
  onClose: () => void;
  onSave: (iso: string) => void;
  dayText?: string;
}) {
  // A past day (008) defaults to the dose's own time; today defaults to now.
  const current =
    dose.record?.givenAt ?? (dayText === 'today' ? new Date(now).toISOString() : dose.at);
  const [hhmm, setHhmm] = useState(utcToLocal(current, zone).hhmm);
  const [error, setError] = useState<string | null>(null);
  return (
    <Sheet title={`When was ${dose.name} given?`} onClose={onClose}>
      <p className="mt-2 text-muted">
        {dad}'s time, {dayText}.
      </p>
      <label className="mt-5 block font-bold" htmlFor="given-at">
        Given at
      </label>
      <input
        id="given-at"
        type="time"
        value={hhmm}
        onChange={(e) => setHhmm(e.target.value)}
        className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
      />
      {error && <Message tone="error">{error}</Message>}
      <Button
        className="mt-6"
        pendingLabel={pending && 'Saving…'}
        onClick={() => {
          if (!hhmm) return setError('Pick a time.');
          const t = localToUtc(date, hhmm, zone);
          if (t > now + 60_000) return setError('That time has not happened yet.');
          onSave(new Date(t).toISOString());
        }}
      >
        Save time
      </Button>
      <Button variant="ghost" className="mt-4" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}

/** "Karachi" for Asia/Karachi, "Los Angeles" for America/Los_Angeles. */
function placeName(zone: string): string {
  return (zone.split('/').at(-1) ?? zone).replace(/_/g, ' ');
}
