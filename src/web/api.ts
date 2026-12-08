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

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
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
    if (failure.code === 'not_signed_in' && !path.startsWith('/api/invite')) {
      signedOutListeners.forEach((fn) => fn());
    }
    throw failure;
  }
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
