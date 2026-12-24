import { useState } from 'react';
import { doseKey, giveAllDoses, offerOnTime, type Dose } from '../../../shared/today';
import { formatHHMM } from '../../../shared/tz';
import type { GiveAllResult } from '../../../shared/types';
import { ApiFailure, api, failedMessage, isFinal, messageOf } from '../../api';
import { useSession } from '../../session';
import { useSheet } from './useSheet';

/** T13b (live QA 8, DESIGN.md): green only when something was given; the rest is information. */
export interface Notice {
  tone: 'success' | 'info';
  text: string;
}

/** Keys that are on: every request in flight, by row (IMP-174), so rows never share one slot. */
function useKeys() {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set());
  const set = (k: string, on: boolean) =>
    setKeys((prev) => {
      const next = new Set(prev);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });
  return [keys, set] as const;
}

/**
 * What can be done to a dose, the same on Today and on a History day: each saves, shows the
 * server's answer on its row at once (`apply`, FR-221), then refreshes the screen (`load`).
 */
export function useDoseActions<S extends object>({
  apply,
  load,
}: {
  apply: (dose: Dose) => void;
  load: () => Promise<void>;
}) {
  const meId = useSession().me.member.id;
  // FR-206: an action's error stays until the next action; a refresh only clears its own.
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useKeys();
  // FR-256 (IMP-094, IMP-253): the rows whose Given or Skip is being saved: they say "Saving…".
  const [saving, setSaving] = useKeys();
  // 003 FR-275 (D-030): a dose just marked given 15-59 minutes late offers "It was on time".
  const [onTimeFix, setOnTimeFix] = useState<Dose | null>(null);
  const { sheet, sheetError, setSheet, saving: fromSheet } = useSheet<S>(setError);
  const show = (dose: Dose) => {
    if (dose.itemId && dose.at) apply(dose);
    void load();
  };

  /** Marks one dose given or skipped (FR-203, FR-204). */
  async function record(
    dose: Dose,
    status: 'given' | 'skipped',
    extra: { reason?: string; givenAt?: string } = {},
  ) {
    const from = fromSheet();
    setBusy(doseKey(dose), true);
    setSaving(doseKey(dose), true);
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
      from.close();
      show(saved);
      const r = saved.record;
      setOnTimeFix(
        status === 'given' && !extra.givenAt && r && offerOnTime(saved.at, r.givenAt ?? r.at)
          ? saved
          : null,
      );
    } catch (err) {
      from.failed(err, failedMessage(dose, err, meId));
      // FR-286: a save with no answer may have been recorded, so look before anyone tries again.
      if (isFinal(err) || (err instanceof ApiFailure && err.code === 'offline')) void load();
    } finally {
      setSaving(doseKey(dose), false);
      setBusy(doseKey(dose), false);
    }
  }

  async function undo(dose: Dose) {
    if (!dose.record) return;
    const from = fromSheet();
    setBusy(doseKey(dose), true);
    setNotice(null);
    setError(null);
    try {
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/undo`);
      from.close();
      setNotice({
        tone: 'info',
        text: `${dose.name} ${formatHHMM(dose.hhmm)} is open again.`,
      });
      show(saved);
    } catch (err) {
      from.failed(err, failedMessage(dose, err, meId));
      void load();
    } finally {
      setBusy(doseKey(dose), false);
    }
  }

  async function changeTime(dose: Dose, givenAt: string) {
    if (!dose.record) return;
    const from = fromSheet();
    setBusy(doseKey(dose), true);
    setError(null);
    try {
      // FR-216: one step on the server, so a failure leaves the dose as it was.
      const saved = await api<Dose>('POST', `/api/doses/${dose.record.id}/time`, { givenAt });
      from.close();
      setOnTimeFix(null);
      show(saved);
    } catch (err) {
      from.failed(err, failedMessage(dose, err, meId));
      void load();
    } finally {
      setBusy(doseKey(dose), false);
    }
  }

  /** 003 FR-276 (D-030): every dose at this time that can be given together. */
  async function giveAll(doses: Dose[], at: string, onTime: boolean) {
    const from = fromSheet();
    setBusy(`all|${at}`, true);
    setNotice(null);
    setError(null);
    setOnTimeFix(null);
    try {
      const r = await api<GiveAllResult>('POST', '/api/doses/all', {
        doses: giveAllDoses(doses, at).map((d) => ({ itemId: d.itemId, at: d.at })),
        ...(onTime ? { givenAt: at } : {}),
      });
      from.close();
      r.doses.forEach(apply);
      const mine = r.doses.filter((d) => !r.alreadyMarked.some((m) => m.itemId === d.itemId));
      setNotice({
        tone: mine.length ? 'success' : 'info',
        text: [
          mine.length ? `Marked given: ${mine.map((d) => d.name).join(', ')}.` : '',
          ...r.alreadyMarked.map(
            (m) =>
              `${m.by} already marked ${m.name} ${m.status === 'given' ? 'given' : 'skipped'}.`,
          ),
        ]
          .filter(Boolean)
          .join(' '),
      });
    } catch (err) {
      from.failed(err, messageOf(err));
    } finally {
      void load();
      setBusy(`all|${at}`, false);
    }
  }

  /** 005 FR-406, FR-407: alarm controls on a ringing dose. */
  async function alarm(dose: Dose, action: 'snooze' | 'end') {
    setBusy(doseKey(dose), true);
    setNotice(null);
    setError(null);
    try {
      await api('POST', `/api/alerts/${action}`, { itemId: dose.itemId, at: dose.at });
      if (action === 'end')
        setNotice({
          tone: 'info',
          text: `Alarm off on this phone for ${dose.name}. It is still open.`,
        });
    } catch (err) {
      setError(messageOf(err));
    } finally {
      void load();
      setBusy(doseKey(dose), false);
    }
  }

  return {
    sheet,
    sheetError,
    setSheet,
    error,
    setError,
    notice,
    setNotice,
    busy,
    setBusy,
    saving,
    onTimeFix,
    record,
    undo,
    changeTime,
    giveAll,
    alarm,
  };
}
