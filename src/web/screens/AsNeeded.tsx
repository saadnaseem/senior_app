import { kindEdge } from '../components/KindTag';
// 013 FR-1303 to FR-1305 (D-031): as-needed medicines on Today.
import { useState, type ReactNode } from 'react';
import {
  asNeededCheck,
  checkText,
  limitsText,
  whenText,
  type AsNeededCheck,
} from '../../shared/asNeeded';
import type { LogItem } from '../../shared/measurements';
import { isolate } from '../../shared/bidi';
import { careDate, formatHHMM, localToUtcPast, utcToLocal } from '../../shared/tz';
import { ApiFailure, api, messageOf } from '../api';
import { newId } from '../live';
import { Button } from '../components/Button';
import { Message } from '../components/Message';
import { Sheet } from '../components/Sheet';
import { CheckIcon } from '../components/icons';

export type Prn = LogItem & { asNeeded: NonNullable<LogItem['asNeeded']> };
export const isPrn = (l: LogItem): l is Prn => Boolean(l.asNeeded);

/** FR-1303: one card per as-needed medicine, after the doses. */
export function AsNeededSection({
  items,
  zone,
  date,
  now,
  onGive,
  given,
}: {
  items: Prn[];
  zone: string;
  date: string;
  now: number;
  onGive: (item: Prn) => void;
  /** FR-1311: today's doses of it, with Edit and Remove. */
  given: (item: Prn) => ReactNode;
}) {
  if (!items.length) return null;
  return (
    <section className="mt-6" aria-labelledby="prn-h">
      <h2 id="prn-h" className="text-title font-bold">
        As needed
      </h2>
      {/* IMP-195: rows like the doses (DESIGN.md: rows, not cards), with the medicine edge. */}
      <ul className="-mx-3 mt-2 flex flex-col gap-3">
        {items.map((l) => {
          const last = l.asNeeded.recent[0];
          const count = l.asNeeded.recent.filter((g) => careDate(g.takenAt, zone) === date).length;
          const gap = l.asNeeded.gapHours;
          const full = l.asNeeded.maxPerDay !== null && count >= l.asNeeded.maxPerDay;
          const next = last && gap !== null ? Date.parse(last.takenAt) + gap * 3_600_000 : null;
          return (
            <li
              key={l.itemId}
              data-edge="medicine"
              className={`rounded-xl border border-line shadow-sm bg-surface px-3 py-4 ${kindEdge('medicine')}`}
            >
              <p className="text-title font-bold break-words">{l.name}</p>
              {l.doseText && <p className="text-muted break-words">{l.doseText}</p>}
              <p className="mt-1">
                {last
                  ? `Last given ${whenText(last.takenAt, now, zone)} by ${isolate(last.by)}`
                  : 'Not given in the last 24 hours'}
              </p>
              <p className="text-muted">
                {count} today
                {l.asNeeded.maxPerDay !== null && ` · at most ${l.asNeeded.maxPerDay}`}
                {full && " · today's limit is reached"}
                {!full &&
                  next !== null &&
                  next > now &&
                  ` · next from ${whenText(new Date(next).toISOString(), now, zone)}`}
              </p>
              <Button
                small
                variant="ghost"
                className="mt-3 min-w-28"
                onClick={() => onGive(l)}
                aria-label={`Given: ${l.name}`}
              >
                <CheckIcon />
                Given
              </Button>
              {given(l)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * FR-1304 / FR-1305: Given now or at a picked time. Too soon or too many asks first, with Cancel
 * as the main button; the server checks again (FR-1306) and its answer is shown the same way.
 */
export function AsNeededSheet({
  dad,
  item,
  zone,
  date,
  now,
  onClose,
  onSaved,
}: {
  dad: string;
  item: Prn;
  zone: string;
  date: string;
  now: number;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const local = (at: number): AsNeededCheck | null =>
    asNeededCheck(
      item.asNeeded,
      item.asNeeded.recent,
      at,
      (g) => careDate(g.takenAt, zone) === careDate(at, zone),
    );
  // 004 FR-347 (IMP-247): one dose per open sheet, however often it is tried.
  const [requestId] = useState(newId);
  const [picking, setPicking] = useState(false);
  const [hhmm, setHhmm] = useState(utcToLocal(now, zone).hhmm);
  // IMP-175: `at: null` means "now". `now` moves on every tick of Today's clock, so a stored
  // instant turned "give another now" into "at 3:05 PM" and saved the time the sheet opened.
  const [ask, setAsk] = useState<{ text: string; at: number | null; max: boolean } | null>(() => {
    const c = local(now);
    return c ? { text: checkText(c, now, zone), at: null, max: c.kind === 'max' } : null;
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function give(at: number | null, confirmed: boolean) {
    setPending(true);
    setError(null);
    try {
      await api('POST', '/api/measurements', {
        kind: 'custom',
        itemId: item.itemId,
        value: null,
        requestId,
        ...(at !== null ? { takenAt: new Date(at).toISOString() } : {}),
        ...(confirmed ? { confirmed: true } : {}),
      });
      onSaved(`${isolate(item.name)} given at ${formatHHMM(utcToLocal(at ?? now, zone).hhmm)}.`);
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'as_needed_check') {
        // FR-1306: given on another phone meanwhile.
        setAsk({
          text: err.message.replace(`${item.name}: `, ''),
          at,
          max: (err.data.check as AsNeededCheck | undefined)?.kind === 'max',
        });
      } else setError(messageOf(err));
    } finally {
      setPending(false);
    }
  }

  function pick() {
    if (!hhmm) return setError('Pick a time.');
    const at = localToUtcPast(date, hhmm, zone, now); // 013 FR-1312
    if (at > now + 60_000) return setError('That time has not happened yet.');
    const c = local(at);
    if (c) return setAsk({ text: checkText(c, now, zone), at, max: c.kind === 'max' });
    void give(at, false);
  }

  if (ask) {
    return (
      <Sheet
        title={
          ask.max
            ? `${item.name}: today's limit is reached`
            : `Check before giving ${item.name} again`
        }
        onClose={onClose}
      >
        <Message tone="warning">
          <p className="font-bold">{ask.text}</p>
          <p className="mt-1">{limitsText(item.asNeeded)}.</p>
        </Message>
        <p className="mt-3">Check with the family before you give another.</p>
        {error && <Message tone="error">{error}</Message>}
        <Button className="mt-6" onClick={onClose} data-autofocus>
          Cancel
        </Button>
        {/* FR-1312 (IMP-232): it may have been given earlier and not logged. */}
        <Button
          variant="ghost"
          className="mt-3"
          disabled={pending}
          onClick={() => {
            setAsk(null);
            setError(null);
            setPicking(true);
          }}
        >
          Pick the time it was given
        </Button>
        <Button
          variant="ghost"
          className="mt-3"
          pendingLabel={pending && 'Saving…'}
          onClick={() => void give(ask.at, true)}
        >
          Yes, give another{' '}
          {ask.at === null ? 'now' : `at ${formatHHMM(utcToLocal(ask.at, zone).hhmm)}`}
        </Button>
      </Sheet>
    );
  }
  return (
    <Sheet title={`Give ${item.name}`} onClose={onClose}>
      {item.doseText && <p className="mt-2">{item.doseText}</p>}
      <p className="mt-2 text-muted">{limitsText(item.asNeeded)}.</p>
      {picking && (
        <>
          <label className="mt-5 block font-bold" htmlFor="prn-at">
            Given at
          </label>
          <p className="text-muted">{dad}'s time, today.</p>
          <input
            id="prn-at"
            type="time"
            value={hhmm}
            onChange={(e) => setHhmm(e.target.value)}
            className="mt-2 block min-h-14 w-full rounded-xl border-2 border-ink bg-surface px-4 font-mono text-button text-ink"
          />
        </>
      )}
      {error && <Message tone="error">{error}</Message>}
      {picking ? (
        <Button className="mt-6" pendingLabel={pending && 'Saving…'} onClick={pick}>
          Save
        </Button>
      ) : (
        <Button
          className="mt-6"
          pendingLabel={pending && 'Saving…'}
          onClick={() => void give(null, false)}
        >
          Given now
        </Button>
      )}
      {!picking && (
        <Button variant="ghost" className="mt-3" onClick={() => setPicking(true)}>
          Pick the time it was given
        </Button>
      )}
      <Button variant="ghost" className="mt-3" onClick={onClose}>
        Cancel
      </Button>
    </Sheet>
  );
}
