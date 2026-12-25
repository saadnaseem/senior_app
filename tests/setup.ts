import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { afterEach, beforeEach } from 'vitest';
import { setClock } from '../src/worker/lib/clock';
import { setOutbound } from '../src/worker/lib/outbound';

/** The app's page, so no test needs `vite build` to have run first (IMP-330). */
const page = (): Response =>
  new Response('<!doctype html><title>Care chart</title>', {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });

beforeEach(async () => {
  (env as { ASSETS: Pick<Fetcher, 'fetch'> }).ASSETS = { fetch: async () => page() };
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

afterEach(async () => {
  setClock(null);
  setOutbound(null);
  await reset();
});
