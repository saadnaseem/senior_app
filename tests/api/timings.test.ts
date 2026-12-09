import { afterEach, describe, expect, it, vi } from 'vitest';
import { Phone, setupCircle } from './helpers';

// 003 NFR-213 (IMP-100): timing numbers from signed-in phones, and nothing else.
describe('NFR-213 timings', () => {
  afterEach(() => vi.restoreAllMocks());
  const send = (p: Phone, body: unknown) => p.req('POST', '/api/timings', body);

  it('NFR-213: known names and 0–60 000 ms are logged with the location, nothing personal', async () => {
    const { owner } = await setupCircle();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const r = await send(owner, {
      timings: [
        { name: 'care:boot', ms: 812 },
        { name: 'care:to:history', ms: 334 },
      ],
    });
    expect(r.status).toBe(204);
    const lines = log.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
    const timed = lines.filter((l) => l.event === 'timing');
    expect(timed.map((l) => [l.name, l.ms])).toEqual([
      ['care:boot', 812],
      ['care:to:history', 334],
    ]);
    for (const l of timed) expect(Object.keys(l).sort()).toEqual(['colo', 'event', 'ms', 'name']);
  });

  it('NFR-213: unknown names, bad numbers, too many and a missing session are refused', async () => {
    const { owner } = await setupCircle();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    for (const body of [
      { timings: [{ name: 'care:to:secret', ms: 5 }] },
      { timings: [{ name: 'care:boot', ms: -1 }] },
      { timings: [{ name: 'care:boot', ms: 60_001 }] },
      { timings: [{ name: 'care:boot', ms: 1.5 }] },
      { timings: Array.from({ length: 21 }, () => ({ name: 'care:boot', ms: 1 })) },
      { timings: [] },
    ]) {
      expect((await send(owner, body)).status).toBe(400);
    }
    expect(
      (await send(new Phone('203.0.113.7'), { timings: [{ name: 'care:boot', ms: 5 }] })).status,
    ).toBe(401);
    expect(log.mock.calls.filter((c) => String(c[0]).includes('"timing"'))).toEqual([]);
  });
});
