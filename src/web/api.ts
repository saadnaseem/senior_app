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

/** FR-286: a change that got no answer may still have been saved, so it never says "not saved". */
export const NO_ANSWER =
  'No answer from the server. It may or may not have been saved: check before you try again.';

/** The request did not reach the server, or its answer did not reach us. */
export const NO_CONNECTION = 'No connection';

type Listener = () => void;
const signedOutListeners = new Set<Listener>();

/** The app shell listens so any 401 from a signed-in screen sends the phone to "no access". */
export function onSignedOut(fn: Listener): () => void {
  signedOutListeners.add(fn);
  return () => signedOutListeners.delete(fn);
}

// 018 FR-1830: any admin tool, on any screen, may answer that it needs Google first.
const googleListeners = new Set<Listener>();
export function onGoogleNeeded(fn: Listener): () => void {
  googleListeners.add(fn);
  return () => googleListeners.delete(fn);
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
 * screen opened again draws at once and then refreshes. NFR-211 (IMP-098): a saved change no
 * longer throws these away; it marks them out of date, so a screen can still show its earlier
 * content (saying "Updating…") while the fresh answer comes. `peek` never returns an out-of-date
 * copy; `shown` does, for drawing only.
 */
const recent = new Map<string, { at: number; data: unknown; stale: boolean }>();
const RECENT_MS = 5 * 60_000;
const SHOWN_MS = 30 * 60_000;
// Bumped by every saved change: a read that started before it is not kept or shared after it.
let generation = 0;
export function peek<T>(path: string, maxAgeMs = RECENT_MS): T | null {
  const hit = recent.get(path);
  return hit && !hit.stale && Date.now() - hit.at < maxAgeMs ? (hit.data as T) : null;
}

/** NFR-211: what this screen last showed (up to 30 minutes old), and whether it is out of date. */
export function shown<T>(path: string): { data: T; stale: boolean } | null {
  const hit = recent.get(path);
  if (!hit || Date.now() - hit.at >= SHOWN_MS) return null;
  return { data: hit.data as T, stale: hit.stale || Date.now() - hit.at >= RECENT_MS };
}

/**
 * 002 FR-142: after a saved change, put the server's answer into the kept copy of a read
 * straight away (fresh, so no "Updating…"), when this phone already had one. The screen still
 * asks the server again when it opens.
 */
export function patchShown<T>(path: string, fn: (data: T) => T): void {
  const hit = recent.get(path);
  if (!hit) return;
  recent.set(path, { at: Date.now(), data: fn(hit.data as T), stale: false });
}

// FR-222: the same read already on its way is shared, not sent twice.
const inFlight = new Map<string, Promise<unknown>>();
// FR-222: reads started at launch, used once by the screen that asks next.
const early = new Map<string, { at: number; p: Promise<unknown> }>();
const EARLY_MS = 10_000;

// NFR-215: saves on their way, so an update never reloads over one.
let writes = 0;
export const isWriting = () => writes > 0;

export function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (method !== 'GET') {
    // A read already on its way may predate this change: later reads must not join it.
    inFlight.clear();
    early.clear();
    writes++;
    return send<T>(method, path, body).finally(() => writes--);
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

/** 003 FR-286 (IMP-253): how long to wait for an answer before giving up. */
const WRITE_WAIT_MS = 12_000;
const READ_WAIT_MS = 30_000;
// 017: sending a recording on a slow phone, then up to 15 s on the server (FR-1715).
const SPEECH_WAIT_MS = 45_000;

/** FR-286: kept copies are for drawing only until the server is asked again. */
function markStale(): void {
  generation++;
  for (const hit of recent.values()) hit.stale = true;
  inFlight.clear();
}

async function send<T>(method: string, path: string, body?: unknown, quiet = false): Promise<T> {
  const gen = generation;
  let res: Response;
  let data: { error?: { code?: ErrorCode; message?: string } & Record<string, unknown> } | null;
  // Not AbortSignal.timeout: phones older than 2022 do not have it.
  const stop = new AbortController();
  const timer = setTimeout(
    () => stop.abort(),
    path === '/api/speech/read' ? SPEECH_WAIT_MS : method === 'GET' ? READ_WAIT_MS : WRITE_WAIT_MS,
  );
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      // 003 FR-221: X-Live-Id lets the server skip echoing this write back to this tab.
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Live-Id': LIVE_ID },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
      signal: stop.signal,
    });
    // The wait covers the whole answer: a body that stalls half way is no answer either.
    data = (await res.json().catch((err: unknown) => {
      if (stop.signal.aborted) throw err;
      return null;
    })) as typeof data;
  } catch {
    if (!quiet) setUnreachable(true);
    // FR-286: a change with no answer may have reached the server, so what is kept may be old.
    if (method !== 'GET') markStale();
    throw new ApiFailure(
      'offline',
      method !== 'GET' && stop.signal.aborted ? NO_ANSWER : `${NO_CONNECTION} — try again.`,
      0,
      {},
    );
  } finally {
    clearTimeout(timer);
  }
  setUnreachable(false);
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
    if (failure.code === 'google_needed') googleListeners.forEach((fn) => fn());
    throw failure;
  }
  if (method !== 'GET') {
    markStale(); // NFR-211: kept for drawing, but the next read asks the server.
  }
  // FR-294 (IMP-256): "OK" with no JSON is not the server's answer (a Wi-Fi sign-in page).
  if (data === null)
    throw new ApiFailure(
      'server_error',
      'Something went wrong on our side. Please try again.',
      res.status,
      {},
    );
  if (method === 'GET' && gen === generation)
    recent.set(path, { at: Date.now(), data, stale: false });
  return data as T;
}

/** 003 FR-206: a refusal that trying again cannot fix; its sheet closes and the page says why. */
export function isFinal(err: unknown): boolean {
  return (
    err instanceof ApiFailure && ['dose_taken', 'dose_unknown', 'record_gone'].includes(err.code)
  );
}

export function messageOf(err: unknown): string {
  return err instanceof ApiFailure ? err.message : 'Something went wrong. Please try again.';
}

/** FR-206: a refused dose says plainly that this tap did not count, and who already did it. */
export function failedMessage(
  dose: { name: string; hhmm: string },
  err: unknown,
  meId?: string,
): string {
  const what = `${dose.name} ${formatHHMM(dose.hhmm)}`;
  // T13b (live QA 9): a second quick tap (or another phone of the same person) is not "someone".
  if (err instanceof ApiFailure && err.code === 'dose_taken' && meId && err.data.byId === meId)
    return `${what} was already marked by you. Nothing more was saved.`;
  if (err instanceof ApiFailure && err.code === 'dose_taken')
    return `Not saved: ${err.message} Check with them before giving ${what} again.`;
  return `${what}: ${messageOf(err)}`;
}
