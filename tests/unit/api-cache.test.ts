import { afterEach, describe, expect, it, vi } from 'vitest';

// 003 FR-222 (IMP-067): reads are shared while on their way, drawn again from memory, and
// never outlive a saved change.
async function fresh() {
  vi.resetModules();
  return import('../../src/web/api');
}

type Reply = { status: number; body: unknown };
function stubFetch(replies: Record<string, Reply[]>) {
  const calls: string[] = [];
  const resolvers: Array<() => void> = [];
  const fn = vi.fn((url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    calls.push(key);
    const r = replies[key]?.shift() ?? { status: 200, body: {} };
    return new Promise<Response>((resolve) =>
      resolvers.push(() => resolve(new Response(JSON.stringify(r.body), { status: r.status }))),
    );
  });
  vi.stubGlobal('fetch', fn);
  const flush = async () => {
    for (let round = 0; round < 5; round++) {
      while (resolvers.length) resolvers.shift()!();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  return { calls, flush };
}

afterEach(() => vi.unstubAllGlobals());

describe('CK-222 reads are shared and remembered', () => {
  it('FR-222: two screens asking at once send one request', async () => {
    const { api } = await fresh();
    const net = stubFetch({ 'GET /api/today': [{ status: 200, body: { n: 1 } }] });
    const a = api('GET', '/api/today');
    const b = api('GET', '/api/today');
    await net.flush();
    expect(await a).toEqual({ n: 1 });
    expect(await b).toEqual({ n: 1 });
    expect(net.calls).toEqual(['GET /api/today']);
  });

  it('FR-222: the last answer is drawn again, and a saved change forgets it', async () => {
    const { api, peek } = await fresh();
    const net = stubFetch({ 'GET /api/schedule': [{ status: 200, body: { items: [] } }] });
    const r = api('GET', '/api/schedule');
    await net.flush();
    await r;
    expect(peek('/api/schedule')).toEqual({ items: [] });
    const w = api('POST', '/api/doses', {});
    await net.flush();
    await w;
    expect(peek('/api/schedule')).toBeNull();
  });

  it('FR-222: a read that started before a save is not joined or kept after it', async () => {
    const { api, peek } = await fresh();
    const net = stubFetch({
      'GET /api/today': [
        { status: 200, body: { v: 'before' } },
        { status: 200, body: { v: 'after' } },
      ],
    });
    const old = api('GET', '/api/today');
    const w = api('POST', '/api/doses', {});
    const next = api('GET', '/api/today');
    await net.flush();
    await Promise.all([old, w]);
    expect(await next).toEqual({ v: 'after' });
    expect(net.calls.filter((c) => c === 'GET /api/today')).toHaveLength(2);
    // It also started before the save had returned, so it is not remembered either.
    expect(peek('/api/today')).toBeNull();
  });

  it('FR-222: a refused launch read stays quiet and the screen asks again', async () => {
    const { api, onSignedOut, prefetch } = await fresh();
    const net = stubFetch({
      'GET /api/today': [
        { status: 401, body: { error: { code: 'not_signed_in', message: 'x' } } },
        { status: 200, body: { ok: 1 } },
      ],
    });
    const out = vi.fn();
    onSignedOut(out);
    prefetch('/api/today');
    await net.flush();
    expect(out).not.toHaveBeenCalled();
    const r = api('GET', '/api/today');
    await net.flush();
    expect(await r).toEqual({ ok: 1 });
    expect(net.calls).toEqual(['GET /api/today', 'GET /api/today']);
  });

  it('FR-222: a launch read that already answered is not reused by a later refresh', async () => {
    const { api, peek, prefetch } = await fresh();
    const net = stubFetch({
      'GET /api/today': [
        { status: 200, body: { v: 'launch' } },
        { status: 200, body: { v: 'later' } },
      ],
    });
    prefetch('/api/today');
    await net.flush();
    expect(peek('/api/today')).toEqual({ v: 'launch' });
    const r = api('GET', '/api/today');
    await net.flush();
    expect(await r).toEqual({ v: 'later' });
  });
});
