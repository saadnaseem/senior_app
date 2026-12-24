import { afterEach, describe, expect, it, vi } from 'vitest';
import { outbound, setOutbound } from '../../src/worker/lib/outbound';

describe('CK-414 one outbound call has 5 seconds (IMP-238)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('FR-414: an outbound call is aborted after 5 s', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let signal: AbortSignal | undefined;
    setOutbound((_url, init) => {
      signal = init!.signal!;
      return new Promise<Response>(() => {}); // never answers
    });
    let error: Error | null = null;
    const call = outbound('https://example.invalid/').catch((e: Error) => {
      error = e;
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect([error, signal!.aborted]).toEqual([null, false]);
    await vi.advanceTimersByTimeAsync(1);
    await call;
    expect(error!.message).toBe('no answer in 5 seconds');
    expect(signal!.aborted).toBe(true);
  });

  it('017 FR-1715: a slower service can be given longer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setOutbound(() => new Promise<Response>(() => {}));
    let error: Error | null = null;
    const call = outbound('https://example.invalid/', {}, 10_000).catch((e: Error) => {
      error = e;
    });
    await vi.advanceTimersByTimeAsync(9999);
    expect(error).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await call;
    expect(error!.message).toBe('no answer in 10 seconds');
  });

  it('FR-414: a service that sends its headers and then stalls is given up too', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setOutbound(
      async () => new Response(new ReadableStream({ pull: () => new Promise(() => {}) })),
    );
    const call = expect(outbound('https://example.invalid/')).rejects.toThrow('5 seconds');
    await vi.advanceTimersByTimeAsync(5000);
    await call;
  });

  it('FR-414: an answer in time comes back with its status and body, and leaves no timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    setOutbound(async () => Response.json({ ok: true }, { status: 429 }));
    const r = await outbound('https://example.invalid/');
    expect([r.status, await r.json()]).toEqual([429, { ok: true }]);
    expect(vi.getTimerCount()).toBe(0);
    setOutbound(async () => new Response(null, { status: 204 }));
    expect((await outbound('https://example.invalid/')).status).toBe(204);
  });
});
