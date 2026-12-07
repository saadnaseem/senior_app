import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { afterEach, beforeEach } from 'vitest';
import { setClock } from '../src/worker/lib/clock';
import { setOutbound } from '../src/worker/lib/outbound';

beforeEach(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});

afterEach(async () => {
  setClock(null);
  setOutbound(null);
  await reset();
});
