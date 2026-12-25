import { useEffect, useRef } from 'react';

const POLL_MS = 30_000;

/** A fresh id, also on phones without `crypto.randomUUID`. */
export function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * 003 FR-221: this tab's id. It is sent on the live socket and on every write, so the
 * server does not echo a change back to the tab that made it (that tab already has it).
 */
export const LIVE_ID: string = newId();

/**
 * 003 FR-221: wrap a loader so that when calls overlap only the newest one's result
 * is applied; an older reply that lands later is dropped.
 */
export function latestOnly<T>(
  run: () => Promise<T>,
  apply: (value: T) => void,
  fail: (err: unknown) => void,
): () => Promise<void> {
  let seq = 0;
  return async () => {
    const mine = ++seq;
    try {
      const value = await run();
      if (mine === seq) apply(value);
    } catch (err) {
      if (mine === seq) fail(err);
    }
  };
}
const PING_MS = 25_000;

/** What each open screen wants done when someone in the circle records something. */
const screens = new Set<() => void>();
const fireAll = () => screens.forEach((fn) => fn());

/**
 * FR-208/FR-209: call `onChange` whenever someone in the circle records something, when the app
 * comes back to the front, and when the phone is back online.
 */
export function useLive(onChange: () => void): void {
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    const fire = () => cb.current();
    screens.add(fire);
    return () => void screens.delete(fire);
  }, []);
}

/**
 * NFR-216 (IMP-263): the app's one WebSocket, open while signed in and kept across tab changes.
 * While it is down it polls every 30 s and keeps reconnecting, but only while the app is visible:
 * a hidden app asks nothing, and catches up the moment it is shown again.
 */
export function openLive(fire: () => void = fireAll): () => void {
  let ws: WebSocket | null = null;
  let stopped = false;
  let retry = 1_000;
  let poll: number | undefined;
  let ping: number | undefined;
  let reconnect: number | undefined;
  let missed = false; // it was down: catch up once it is back
  const hidden = () => document.visibilityState === 'hidden';

  const startPoll = () => {
    poll ??= window.setInterval(() => {
      if (!hidden()) fire();
    }, POLL_MS);
  };
  const stopPoll = () => {
    window.clearInterval(poll);
    poll = undefined;
  };
  const connect = () => {
    window.clearTimeout(reconnect);
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const mine = new WebSocket(`${proto}://${location.host}/api/live?id=${LIVE_ID}`);
    ws = mine;
    let heard = performance.now();
    mine.onopen = () => {
      retry = 1_000;
      stopPoll();
      if (missed) fire();
      missed = false;
      heard = performance.now();
      ping = window.setInterval(() => {
        // IMP-341: a socket that has answered nothing for two pings is dead (a change of network
        // gives no close event): drop it, so polling and the reconnect take over.
        if (performance.now() - heard > 2 * PING_MS + 5_000) {
          mine.onclose = null;
          mine.close();
          return closed();
        }
        if (mine.readyState === WebSocket.OPEN) mine.send('ping');
      }, PING_MS);
    };
    mine.onmessage = (e) => {
      heard = performance.now();
      if (e.data !== 'pong') fire();
    };
    const closed = () => {
      window.clearInterval(ping);
      if (ws === mine) ws = null;
      if (stopped) return;
      missed = true;
      startPoll();
      if (hidden()) return; // `wake` connects
      reconnect = window.setTimeout(() => !hidden() && connect(), retry);
      retry = Math.min(retry * 2, POLL_MS);
    };
    mine.onclose = closed;
  };
  connect();

  // Back in front, or back online: refresh now, and do not wait for the next reconnect attempt,
  // so a "No connection" message clears as soon as it can.
  const wake = () => {
    if (hidden()) return;
    fire();
    if (ws) return;
    retry = 1_000;
    connect();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  return () => {
    stopped = true;
    ws?.close();
    stopPoll();
    window.clearInterval(ping);
    window.clearTimeout(reconnect);
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
  };
}
