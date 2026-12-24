import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ErrorCode } from '../shared/errors';
import { ApiFailure, api, messageOf, shown } from './api';
import { latestOnly } from './live';

/** What a screen knows about one read: its data, whether it is refreshing, and what went wrong. */
export interface Loaded<T> {
  path: string | null;
  data: T | null;
  /** NFR-211: an earlier copy is on screen and a fresh answer is on its way. */
  updating: boolean;
  error: string | null;
  /** Why it failed, for a screen that offers another way on (a day outside the chart). */
  code?: ErrorCode | 'offline';
}

/** The first draw for a path: its own last answer (FR-222), never another path's. */
export function firstState<T>(path: string | null): Loaded<T> {
  const last = path ? shown<T>(path) : null;
  return { path, data: last?.data ?? null, updating: Boolean(last?.stale), error: null };
}

/**
 * 003 FR-292 (IMP-254): reads `path` and applies only the newest answer. `merge` joins a fresh
 * answer with what is already shown (History keeps the older pages).
 */
export function createLoader<T>(
  path: string,
  set: (fn: (s: Loaded<T>) => Loaded<T>) => void,
  merge: (prev: T | null, body: T) => T = (_, body) => body,
): () => Promise<void> {
  // The screen may have moved on to another path by the time an answer lands.
  const mine = (fn: (s: Loaded<T>) => Loaded<T>) => set((s) => (s.path === path ? fn(s) : s));
  return latestOnly(
    () => api<T>('GET', path),
    (body) =>
      mine((s) => ({
        ...s,
        data: merge(s.data, body),
        updating: false,
        error: null,
        code: undefined,
      })),
    (err) =>
      mine((s) => ({
        ...s,
        updating: false,
        error: messageOf(err),
        code: err instanceof ApiFailure ? err.code : undefined,
      })),
  );
}

/**
 * FR-292: one screen's read. Draws the last answer at once, refreshes, and `reload()`s on demand.
 * A null path asks nothing (a form that is not ready). `merge` must be a stable function.
 */
export function useLoader<T>(path: string | null, merge?: (prev: T | null, body: T) => T) {
  const [state, setState] = useState<Loaded<T>>(() => firstState<T>(path));
  // Another path (a range button): its own copy or nothing, in the same draw.
  const now = state.path === path ? state : firstState<T>(path);
  if (now !== state) setState(now);

  const reload = useMemo(
    () => (path ? createLoader<T>(path, setState, merge) : async () => {}),
    [path, merge],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  /** Change what is shown (an older page added) without asking again. */
  const update = useCallback(
    (fn: (data: T | null) => T | null) => setState((s) => ({ ...s, data: fn(s.data) })),
    [],
  );
  return {
    data: now.data,
    updating: now.updating,
    error: now.error,
    code: now.code,
    reload,
    update,
  };
}
