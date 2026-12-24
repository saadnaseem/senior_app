// 003 FR-286, FR-256 (IMP-253): a request that never answers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** fetch that answers GET /ok, and otherwise hangs until it is given up on. */
function stubFetch(stallBody = false) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      if (url === '/ok') return Promise.resolve(new Response('{"n":1}'));
      const stalled = new Promise<never>((_, no) =>
        init.signal!.addEventListener('abort', () => no(new DOMException('', 'AbortError'))),
      );
      stalled.catch(() => {});
      if (stallBody) return Promise.resolve({ ok: true, status: 200, json: () => stalled });
      return stalled;
    }),
  );
}
async function fresh() {
  vi.resetModules();
  return import('../../src/web/api');
}
const outcome = (p: Promise<unknown>) => {
  const o: { err?: { code: string; message: string } } = {};
  p.then(
    () => {},
    (e) => (o.err = e),
  );
  return o;
};

describe('CK-286 no answer', () => {
  it('FR-256, FR-286: a write that never answers fails as offline after 12 s', async () => {
    const { api, isUnreachable, NO_ANSWER } = await fresh();
    stubFetch();
    const o = outcome(api('POST', '/api/doses', {}));
    await vi.advanceTimersByTimeAsync(11_900);
    expect(o.err).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    // It may have been saved, so it never says it was not.
    expect(o.err).toMatchObject({ code: 'offline', message: NO_ANSWER });
    expect(isUnreachable()).toBe(true);
  });

  it('FR-286: a read waits 30 s', async () => {
    const { api } = await fresh();
    stubFetch();
    const o = outcome(api('GET', '/api/today'));
    await vi.advanceTimersByTimeAsync(29_900);
    expect(o.err).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(o.err).toMatchObject({ code: 'offline', message: 'No connection — try again.' });
  });

  it('FR-286: an answer that stalls half way is no answer, never a saved dose', async () => {
    const { api } = await fresh();
    stubFetch(true);
    const o = outcome(api('POST', '/api/doses', {}));
    await vi.advanceTimersByTimeAsync(12_100);
    expect(o.err).toMatchObject({ code: 'offline' });
  });

  it('FR-286: after a change with no answer, kept copies are out of date', async () => {
    const { api, peek, shown } = await fresh();
    stubFetch();
    await api('GET', '/ok');
    expect(peek('/ok')).toEqual({ n: 1 });
    outcome(api('POST', '/api/doses', {}));
    await vi.advanceTimersByTimeAsync(12_100);
    expect(peek('/ok')).toBeNull();
    expect(shown('/ok')).toMatchObject({ stale: true });
  });
});
