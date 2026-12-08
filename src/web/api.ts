import type { ErrorCode } from '../shared/errors';
import { formatHHMM } from '../shared/tz';
import { LIVE_ID } from './live';

export class ApiFailure extends Error {
  constructor(
    public code: ErrorCode | 'offline',
    message: string,
    public status: number,
    public data: Record<string, unknown>,
  ) {
    super(message);
  }
}

type Listener = () => void;
const signedOutListeners = new Set<Listener>();

/** The app shell listens so any 401 from a signed-in screen sends the phone to "no access". */
export function onSignedOut(fn: Listener): () => void {
  signedOutListeners.add(fn);
  return () => signedOutListeners.delete(fn);
}

// 003 FR-220 (improvements IMP-063): whether the last request reached the server.
let unreachable = false;
const connectionListeners = new Set<Listener>();
function setUnreachable(v: boolean) {
  if (unreachable === v) return;
  unreachable = v;
  connectionListeners.forEach((fn) => fn());
}
export const isUnreachable = () => unreachable;
export function onConnectionChange(fn: Listener): () => void {
  connectionListeners.add(fn);
  return () => connectionListeners.delete(fn);
}

/**
 * 003 FR-222 (improvements IMP-067): the last answer to each read, kept in memory only, so a
 * screen opened again draws at once and then refreshes. Any saved change clears it all, so a
 * screen never starts from data older than the phone's own last change.
 */
const recent = new Map<string, { at: number; data: unknown }>();
const RECENT_MS = 5 * 60_000;
// Bumped by every saved change: a read that started before it is not kept or shared after it.
let generation = 0;
export function peek<T>(path: string, maxAgeMs = RECENT_MS): T | null {
  const hit = recent.get(path);
  return hit && Date.now() - hit.at < maxAgeMs ? (hit.data as T) : null;
}

// FR-222: the same read already on its way is shared, not sent twice.
const inFlight = new Map<string, Promise<unknown>>();
// FR-222: reads started at launch, used once by the screen that asks next.
const early = new Map<string, { at: number; p: Promise<unknown> }>();
const EARLY_MS = 10_000;

export function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (method !== 'GET') {
    // A read already on its way may predate this change: later reads must not join it.
    inFlight.clear();
    early.clear();
    return send<T>(method, path, body);
  }
  const pending = inFlight.get(path);
  if (pending) return pending as Promise<T>;
  const e = early.get(path);
  early.delete(path);
  const head = e && Date.now() - e.at < EARLY_MS ? e.p : null;
  // A launch read that was refused is simply asked again, out loud this time.
  const p = (
    head ? (head as Promise<T>).catch(() => send<T>('GET', path)) : send<T>('GET', path)
  ).finally(() => {
    if (inFlight.get(path) === p) inFlight.delete(path);
  });
  inFlight.set(path, p);
  return p;
}

/**
 * FR-222: start a read at launch. A refusal here says nothing to the app (no "signed out",
 * no "offline"): the screen's own request decides, and asks again if this one failed.
 */
export function prefetch(path: string): void {
  if (inFlight.has(path) || early.has(path)) return;
  const p = send('GET', path, undefined, true);
  const entry = { at: Date.now(), p };
  early.set(path, entry);
  // Shared only while on its way: once answered, its data is in `recent` and a later read
  // must ask the server again, not reuse this answer.
  p.then(
    () => early.get(path) === entry && early.delete(path),
    () => undefined, // a refused one stays, so the screen's own read asks again out loud
  );
}

async function send<T>(method: string, path: string, body?: unknown, quiet = false): Promise<T> {
  const gen = generation;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      // 003 FR-221: X-Live-Id lets the server skip echoing this write back to this tab.
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Live-Id': LIVE_ID },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    if (quiet) throw new ApiFailure('offline', 'No connection — try again.', 0, {});
    setUnreachable(true);
    throw new ApiFailure('offline', 'No connection — try again.', 0, {});
  }
  setUnreachable(false);
  const data = (await res.json().catch(() => null)) as {
    error?: { code?: ErrorCode; message?: string } & Record<string, unknown>;
  } | null;
  if (!res.ok) {
    const e = data?.error ?? {};
    const failure = new ApiFailure(
      e.code ?? 'server_error',
      e.message ?? 'Something went wrong on our side. Please try again.',
      res.status,
      e,
    );
    if (!quiet && failure.code === 'not_signed_in' && !path.startsWith('/api/invite')) {
      recent.clear();
      signedOutListeners.forEach((fn) => fn());
    }
    throw failure;
  }
  if (method !== 'GET') {
    generation++;
    recent.clear();
    inFlight.clear();
  } else if (gen === generation) recent.set(path, { at: Date.now(), data });
  return data as T;
}

export function messageOf(err: unknown): string {
  return err instanceof ApiFailure ? err.message : 'Something went wrong. Please try again.';
}

/** FR-206: a refused dose says plainly that this tap did not count, and who already did it. */
export function failedMessage(dose: { name: string; hhmm: string }, err: unknown): string {
  const what = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  if (err instanceof ApiFailure && err.code === 'dose_taken')
    return `Not saved: ${err.message} Check with them before giving ${what} again.`;
  return `${what}: ${messageOf(err)}`;
}
