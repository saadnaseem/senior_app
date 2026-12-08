import { useEffect, useRef } from 'react';

const POLL_MS = 30_000;
const PING_MS = 25_000;

/**
 * FR-208/FR-209: call `onChange` whenever someone in the circle records something.
 * Uses the circle's WebSocket; while it is down, polls every 30 s and keeps reconnecting.
 * Also refreshes when the app comes back to the foreground or the phone comes back online.
 */
export function useLive(onChange: () => void): void {
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let stopped = false;
    let retry = 1_000;
    let poll: number | undefined;
    let ping: number | undefined;
    let reconnect: number | undefined;
    let opened = false;

    const fire = () => cb.current();
    const startPoll = () => {
      if (poll === undefined) poll = window.setInterval(fire, POLL_MS);
    };
    const stopPoll = () => {
      window.clearInterval(poll);
      poll = undefined;
    };

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/api/live`);
      ws.onopen = () => {
        retry = 1_000;
        stopPoll();
        if (opened) fire(); // catch up on anything missed while disconnected
        opened = true;
        ping = window.setInterval(
          () => ws?.readyState === WebSocket.OPEN && ws.send('ping'),
          PING_MS,
        );
      };
      ws.onmessage = (e) => {
        if (e.data !== 'pong') fire();
      };
      ws.onclose = () => {
        window.clearInterval(ping);
        if (stopped) return;
        opened = true;
        startPoll();
        reconnect = window.setTimeout(connect, retry);
        retry = Math.min(retry * 2, POLL_MS);
      };
    };
    connect();

    const onVisible = () => {
      if (document.visibilityState === 'visible') fire();
    };
    document.addEventListener('visibilitychange', onVisible);
    // Back from no signal: refresh now instead of waiting for the next reconnect attempt,
    // so a "No connection" message clears as soon as the phone is online again.
    window.addEventListener('online', fire);
    return () => {
      stopped = true;
      ws?.close();
      stopPoll();
      window.clearInterval(ping);
      window.clearTimeout(reconnect);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', fire);
    };
  }, []);
}
