// 016 TG-1610: a circle's own database in tests. `CircleHub` is already a SQLite-backed Durable
// Object, one per circle, so its storage stands in for the coming one: no new class or binding.
import { env, runInDurableObject } from 'cloudflare:test';
import { circleDb, migrateCircleDb, type CircleStorage } from '../../src/worker/lib/circleDb';

export const circleStub = (name: string) => env.HUB.get(env.HUB.idFromName(`db:${name}`));

/** Runs `fn` inside the named circle's object, with its database. */
export function inCircle<T>(
  name: string,
  fn: (db: D1Database, storage: CircleStorage, state: DurableObjectState) => Promise<T> | T,
): Promise<T> {
  return runInDurableObject(circleStub(name), (_hub, state) =>
    fn(circleDb(state.storage), state.storage, state),
  );
}

export const migrateCircle = (name: string, migrations = env.TEST_MIGRATIONS) =>
  inCircle(name, (_db, storage) => migrateCircleDb(storage, migrations));
