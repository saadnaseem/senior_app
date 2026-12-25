import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openLive } from '../../src/web/live';

// 003 NFR-216 (IMP-263): the app's one socket, with a stand-in browser.
class FakeSocket {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 0;
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  constructor() {
    FakeSocket.all.push(this);
  }
  /** A socket whose far end has gone without a close event answers nothing. */
  silent = false;
  send() {
    if (!this.silent) this.onmessage?.({ data: 'pong' }); // the hub answers each ping
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
}

let visibility = 'visible';
let page: EventTarget;
let stop = () => {};
const show = (v: 'visible' | 'hidden') => {
  visibility = v;
  page.dispatchEvent(new Event('visibilitychange'));
};
const sockets = () => FakeSocket.all.length;

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  visibility = 'visible';
  page = new EventTarget();
  Object.defineProperty(page, 'visibilityState', { get: () => visibility });
  vi.stubGlobal('document', page);
  vi.stubGlobal(
    'window',
    Object.assign(new EventTarget(), {
      setInterval: (fn: () => void, ms: number) => setInterval(fn, ms),
      clearInterval: (t: never) => clearInterval(t),
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (t: never) => clearTimeout(t),
    }),
  );
  vi.stubGlobal('location', { protocol: 'https:', host: 'care.test' });
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('CK-216 one live socket', () => {
  it('FR-208: a change refreshes; a pong does not; closing ends it', () => {
    const fire = vi.fn();
    stop = openLive(fire);
    const ws = FakeSocket.all[0]!;
    ws.open();
    expect(fire).not.toHaveBeenCalled(); // the screen has just loaded by itself
    ws.onmessage!({ data: 'pong' });
    ws.onmessage!({ data: '{"type":"changed"}' });
    expect(fire).toHaveBeenCalledTimes(1);
    stop();
    vi.advanceTimersByTime(120_000);
    expect([sockets(), fire.mock.calls.length]).toEqual([1, 1]);
  });

  it('FR-209: while the socket is down it polls and reconnects, then catches up once', () => {
    const fire = vi.fn();
    stop = openLive(fire);
    FakeSocket.all[0]!.open();
    FakeSocket.all[0]!.close();
    vi.advanceTimersByTime(1_000);
    expect(sockets()).toBe(2);
    vi.advanceTimersByTime(29_000);
    expect(fire).toHaveBeenCalledTimes(1); // the 30 s poll
    FakeSocket.all[1]!.open();
    expect(fire).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(120_000);
    expect(fire).toHaveBeenCalledTimes(2); // no more polling
  });

  it('NFR-216: hidden, it neither polls nor reconnects; shown, it does both at once', () => {
    const fire = vi.fn();
    stop = openLive(fire);
    FakeSocket.all[0]!.open();
    show('hidden');
    FakeSocket.all[0]!.close();
    vi.advanceTimersByTime(10 * 60_000);
    expect([sockets(), fire.mock.calls.length]).toEqual([1, 0]);
    show('visible');
    expect([sockets(), fire.mock.calls.length]).toEqual([2, 1]);
  });

  it('NFR-216: hidden while a reconnect is waiting, it is not tried until shown', () => {
    stop = openLive(vi.fn());
    FakeSocket.all[0]!.close();
    show('hidden');
    vi.advanceTimersByTime(60_000);
    expect(sockets()).toBe(1);
    show('visible');
    expect(sockets()).toBe(2);
  });
  it('FR-209 (IMP-341): a socket that stops answering is dropped; polling and a new socket take over', () => {
    const fire = vi.fn();
    stop = openLive(fire);
    const ws = FakeSocket.all[0]!;
    ws.open();
    // It answers each ping: it stays, however long.
    vi.advanceTimersByTime(150_000);
    expect([sockets(), ws.readyState]).toEqual([1, 1]);
    ws.silent = true;
    // No answer for more than two pings, and no close event from the network.
    vi.advanceTimersByTime(75_000);
    expect(ws.readyState).toBe(3);
    vi.advanceTimersByTime(1_000);
    expect(sockets()).toBe(2);
    FakeSocket.all[1]!.open();
    expect(fire).toHaveBeenCalled(); // it catches up on what the dead socket missed
  });
});
