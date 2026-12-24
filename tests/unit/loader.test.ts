import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DaySummary, HistoryBody } from '../../src/shared/history';

// 003 FR-292 (IMP-254): the newest answer wins, and one range never shows another's numbers.
async function fresh() {
  vi.resetModules();
  const [api, loader, history] = await Promise.all([
    import('../../src/web/api'),
    import('../../src/web/loader'),
    import('../../src/shared/history'),
  ]);
  return { ...api, ...loader, ...history };
}

/** Each request waits until the test answers it. */
function heldFetch() {
  const waiting: { key: string; answer: (body: unknown, status?: number) => void }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (url: string, init?: RequestInit) =>
        new Promise<Response>((resolve) =>
          waiting.push({
            key: `${init?.method ?? 'GET'} ${url}`,
            answer: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })),
          }),
        ),
    ),
  );
  return waiting;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => vi.unstubAllGlobals());

describe('CK-292 newest answer wins', () => {
  it('FR-292: a read that started before a tap lands last and is dropped', async () => {
    const { api, createLoader, firstState } = await fresh();
    const net = heldFetch();
    let state = firstState<{ given: boolean }>('/api/history/x');
    const load = createLoader<{ given: boolean }>('/api/history/x', (fn) => (state = fn(state)));
    void load(); // before the tap
    const write = api('POST', '/api/doses/1/undo');
    net[1]!.answer({});
    await write;
    void load(); // after the tap
    expect(net.map((n) => n.key)).toEqual([
      'GET /api/history/x',
      'POST /api/doses/1/undo',
      'GET /api/history/x',
    ]);
    net[2]!.answer({ given: false });
    await tick();
    expect(state.data).toEqual({ given: false });
    net[0]!.answer({ given: true });
    await tick();
    expect(state.data).toEqual({ given: false });
  });

  it('FR-292: an answer for a range no longer picked changes nothing', async () => {
    const { createLoader, firstState } = await fresh();
    const net = heldFetch();
    let state = firstState<{ n: number }>('/api/trends?days=90');
    const set = (fn: (s: typeof state) => typeof state) => (state = fn(state));
    void createLoader<{ n: number }>('/api/trends?days=90', set)();
    state = firstState('/api/trends?days=7');
    void createLoader<{ n: number }>('/api/trends?days=7', set)();
    expect(state.data).toBeNull(); // not the other range's numbers
    net[1]!.answer({ n: 7 });
    await tick();
    net[0]!.answer({ n: 90 });
    await tick();
    expect(state).toMatchObject({ path: '/api/trends?days=7', data: { n: 7 } });
  });

  it('NFR-211: an out-of-date copy says it is updating until the answer, or the failure, is in', async () => {
    const { api, createLoader, firstState } = await fresh();
    const net = heldFetch();
    const first = api('GET', '/api/history');
    net[0]!.answer({ n: 1 });
    await first;
    const write = api('POST', '/api/doses', {});
    net[1]!.answer({});
    await write;
    let state = firstState<{ n: number }>('/api/history');
    expect(state).toMatchObject({ data: { n: 1 }, updating: true });
    void createLoader<{ n: number }>('/api/history', (fn) => (state = fn(state)))();
    net[2]!.answer({ error: { code: 'server_error', message: 'Broken.' } }, 500);
    await tick();
    expect(state).toEqual({
      path: '/api/history',
      data: { n: 1 },
      updating: false,
      error: 'Broken.',
      code: 'server_error',
    });
  });

  it('FR-701: a fresh first page keeps the older days already loaded, and their "more"', async () => {
    const { mergeHistory } = await fresh();
    const day = (date: string, given = 0) => ({ date, given }) as DaySummary;
    const body = (days: DaySummary[], more: boolean): HistoryBody => ({
      days,
      more,
      startDate: '2026-12-01',
      editableFrom: '2026-12-01',
    });
    const page = body([day('2026-12-05', 2), day('2026-12-04')], true);
    expect(mergeHistory(null, page)).toEqual(page);
    // Only the first page was shown: the server's "more" stands.
    expect(mergeHistory(body([day('2026-12-05'), day('2026-12-04')], false), page).more).toBe(true);
    // Every older day is loaded: "Show older days" does not come back.
    const all = body([day('2026-12-05'), day('2026-12-04'), day('2026-12-03')], false);
    const merged = mergeHistory(all, page);
    expect(merged.days.map((d) => [d.date, d.given])).toEqual([
      ['2026-12-05', 2],
      ['2026-12-04', 0],
      ['2026-12-03', 0],
    ]);
    expect(merged.more).toBe(false);
  });
});
