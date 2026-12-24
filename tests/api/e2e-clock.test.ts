// Tech-stack §8 (IMP-294): the settable clock answers only on the local e2e clock server.
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../../wrangler.jsonc?raw';
import example from '../../.dev.vars.example?raw';
import mainVars from '../../scripts/e2e.vars?raw';
import { app } from '../../src/worker';
import { now } from '../../src/worker/lib/clock';

const LOCAL = 'http://localhost:8902';
const FAR = '2030-01-01T00:00:00.000Z';
const ask = (origin: string, vars: object, path = '/api/e2e/clock', body: unknown = { now: FAR }) =>
  app.request(
    origin + path,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    { ...env, ...vars } as typeof env,
  );

afterEach(() => vi.useRealTimers());

describe('IMP-294 the e2e clock', () => {
  it('IMP-294: without the variable it is an unknown address, and time does not move', async () => {
    for (const vars of [{}, { E2E_CLOCK: '' }, { E2E_CLOCK: 'off' }]) {
      const r = await ask(LOCAL, vars);
      expect(r.status).toBe(404);
      const unknown = await ask(LOCAL, vars, '/api/no-such-thing');
      expect(unknown.status).toBe(404);
      expect(await r.text()).toBe(await unknown.text());
    }
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1_000);
  });

  it('IMP-294: with the variable set by mistake, any address but localhost still gets 404', async () => {
    for (const origin of [
      'https://seniorapp-test.example.workers.dev',
      'https://care.test',
      'https://localhost.example.com',
    ])
      expect((await ask(origin, { E2E_CLOCK: 'on' })).status).toBe(404);
    expect(Math.abs(now().getTime() - Date.now())).toBeLessThan(1_000);
  });

  it('IMP-294: on the clock server it sets the time, which runs on, and null gives real time back', async () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-23T10:00:00Z'), toFake: ['Date'] });
    const r = await ask(LOCAL, { E2E_CLOCK: 'on' });
    expect(await r.json()).toEqual({ now: FAR });
    vi.setSystemTime(Date.parse('2026-12-23T10:05:00Z'));
    expect(now().toISOString()).toBe('2030-01-01T00:05:00.000Z');
    expect((await ask(LOCAL, { E2E_CLOCK: 'on' }, undefined, { now: 'soon' })).status).toBe(400);
    await ask(LOCAL, { E2E_CLOCK: 'on' }, undefined, { now: null });
    expect(now().toISOString()).toBe('2026-12-23T10:05:00.000Z');
  });

  it('IMP-294: the variable is in no file a deploy or the main e2e server reads', () => {
    expect(config).toContain('"dads-care-chart"');
    for (const text of [config, example, mainVars]) expect(text).not.toContain('E2E_CLOCK');
  });
});

describe('Hosting', () => {
  // Read as wrangler reads it: comments out, then JSON.
  const parsed = JSON.parse(config.replace(/^\s*\/\/.*$/gm, '')) as {
    triggers: { crons: string[] };
    placement: { mode: string; region: string };
    env: Record<string, { triggers: { crons: string[] }; placement?: object }>;
  };

  it('NFR-402: one sweep a minute in each app: 1,440 runs a day, not more', () => {
    for (const c of [parsed, ...Object.values(parsed.env)])
      expect(c.triggers.crons).toEqual(['* * * * *']);
  });

  it('NFR-207: the Worker runs next to the database, and no app overrides it', () => {
    expect(parsed.placement).toEqual({ mode: 'targeted', region: 'gcp:us-west2' });
    for (const c of Object.values(parsed.env)) expect(c.placement).toBeUndefined();
  });
});
