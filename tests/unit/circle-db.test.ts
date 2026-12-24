// 016 TG-1610: the stand-in gives D1's answers on the same calls.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { migrateCircleDb } from '../../src/worker/lib/circleDb';
import { isUniqueViolation } from '../../src/worker/lib/db';
import { inCircle, migrateCircle } from '../support/circle-object';

type Calls = (db: D1Database) => Promise<unknown>;

/** What a call answered: its value, or its error's words. */
const outcome = async (fn: Calls, db: D1Database) => {
  try {
    return { value: await fn(db) };
  } catch (err) {
    return { error: (err as Error).message };
  }
};

/** Runs the same calls on both and returns both outcomes. */
async function both(fn: Calls) {
  const d1 = await outcome(fn, env.DB);
  const own = await inCircle('compare', (db) => outcome(fn, db));
  return { d1, own };
}

async function same(fn: Calls) {
  const { d1, own } = await both(fn);
  expect(own).toEqual(d1);
  return d1 as { value?: unknown; error?: string };
}

const TABLE = `CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE, n REAL, b BLOB)`;
const make: Calls = async (db) => {
  await db.prepare(TABLE).run();
  await db.prepare('CREATE TABLE child (t_id INTEGER NOT NULL REFERENCES t(id))').run();
  await db.batch([
    db.prepare('INSERT INTO t (name, n) VALUES (?, ?)').bind('a', 1),
    db.prepare('INSERT INTO t (name, n) VALUES (?, ?)').bind('b', 2.5),
  ]);
};

/** The parts of `meta` the app may read; sizes and times differ by nature. */
const meta = (r: D1Result) => ({
  changes: r.meta.changes,
  last_row_id: r.meta.last_row_id,
  changed_db: r.meta.changed_db,
  rows_read: r.meta.rows_read,
  rows_written: r.meta.rows_written,
});

describe('016 TG-1610: the stand-in against local D1', () => {
  it('first, all, run and raw give the same rows', async () => {
    await both(make);
    const q = 'SELECT * FROM t ORDER BY id';
    const r = await same(async (db) => [
      await db.prepare(q).first(),
      await db.prepare(q).first('name'),
      await db.prepare(`${q} LIMIT 0`).first(),
      await db.prepare(`${q} LIMIT 0`).first('name'),
      (await db.prepare(q).all()).results,
      (await db.prepare(q).run()).results,
      (await db.prepare(q).all()).success,
      await db.prepare(q).raw(),
      await db.prepare(q).raw({ columnNames: true }),
    ]);
    expect(r.value).toBeDefined();
    const missing = await same((db) => db.prepare(q).first('nope'));
    expect(missing.error).toMatch(/D1_COLUMN_NOTFOUND/);
  });

  it('binds: plain and numbered places, booleans, null, bytes, NaN', async () => {
    await both(make);
    await same((db) =>
      db
        .prepare('SELECT ? AS s, ? AS i, ? AS f, ? AS t, ? AS u, ? AS nothing, ? AS nan')
        .bind('x', 7, 1.5, true, false, null, NaN)
        .first(),
    );
    await same((db) => db.prepare('SELECT ?2 AS b, ?1 AS a, ?2 AS c').bind('one', 'two').first());
    await same(async (db) => {
      const bytes = new Uint8Array([0, 1, 255]);
      await db.prepare('INSERT INTO t (name, b) VALUES (?, ?)').bind('bytes', bytes).run();
      await db.prepare('INSERT INTO t (name, b) VALUES (?, ?)').bind('buffer', bytes.buffer).run();
      return (await db.prepare('SELECT name, b, typeof(b) AS k FROM t').all()).results;
    });
    await same((db) =>
      db
        .prepare('SELECT value FROM json_each(?) ORDER BY 1')
        .bind(JSON.stringify(['q', 'p']))
        .raw(),
    );
  });

  it('refuses the same wrong binds', async () => {
    for (const bad of [undefined, { a: 1 }, 5n, Symbol.iterator]) {
      const { d1, own } = await both((db) => db.prepare('SELECT ? AS x').bind(bad).first());
      expect(own).toHaveProperty('error');
      expect(d1).toHaveProperty('error');
      expect((own as { error: string }).error).toMatch(/D1_TYPE_ERROR/);
    }
    for (const args of [[], ['a', 'b']])
      expect(
        await same((db) =>
          db
            .prepare('SELECT ? AS x')
            .bind(...args)
            .first(),
        ),
      ).toHaveProperty('error');
  });

  it('meta: changes, last row id and rows counted, also for no-ops and RETURNING', async () => {
    await both(make);
    for (const q of [
      "UPDATE t SET n = 9 WHERE name = 'a'",
      "UPDATE t SET n = 9 WHERE name = 'zz'",
      "INSERT OR IGNORE INTO t (name) VALUES ('a')",
      "INSERT INTO t (name) VALUES ('c') RETURNING id, name",
      "INSERT INTO t (name, n) VALUES ('a', 5) ON CONFLICT (name) DO UPDATE SET n = excluded.n",
      "DELETE FROM t WHERE name = 'c'",
      'SELECT COUNT(*) AS n FROM t',
    ])
      await same(async (db) => {
        const r = await db.prepare(q).run();
        return [q, meta(r), r.results];
      });
  });

  it('a join that repeats a column name keeps the same value', async () => {
    await both(make);
    await same((db) =>
      db.prepare("SELECT x.*, y.* FROM t x JOIN t y ON y.name = 'b' WHERE x.name = 'a'").first(),
    );
  });

  it('errors read the same: unique, foreign key, NOT NULL, bad SQL, nothing to run', async () => {
    await both(make);
    for (const q of [
      "INSERT INTO t (name) VALUES ('a')",
      'INSERT INTO child (t_id) VALUES (99)',
      'INSERT INTO child (t_id) VALUES (NULL)',
      'SELECT * FROM missing',
      'SELEC 1',
    ])
      expect(await same((db) => db.prepare(q).run()), q).toHaveProperty('error');
    const seen = await inCircle('compare', (db) =>
      db
        .prepare("INSERT INTO t (name) VALUES ('a')")
        .run()
        .catch((e: unknown) => isUniqueViolation(e)),
    );
    expect(seen).toBe(true);
    expect(await same((db) => db.batch([]))).toHaveProperty('error');
  });

  it('batch: answers in order, sees its own writes, and one result per statement', async () => {
    await both(make);
    await same(async (db) => {
      const r = await db.batch([
        db.prepare("INSERT INTO t (name) VALUES ('c')"),
        db.prepare('SELECT name FROM t ORDER BY id'),
        db.prepare("UPDATE t SET n = 0 WHERE name IN ('a', 'c')"),
      ]);
      return r.map((x) => [meta(x), x.results]);
    });
  });

  it('a failing batch changes nothing, wherever it fails', async () => {
    await both(make);
    const bad = "INSERT INTO t (name) VALUES ('a')";
    const good = ["INSERT INTO t (name) VALUES ('x')", 'UPDATE t SET n = -1', 'DELETE FROM t'];
    for (let at = 0; at <= good.length; at++) {
      const r = await same(async (db) => {
        const list = [...good.slice(0, at), bad, ...good.slice(at)];
        // Once everything is deleted 'a' is free again: fail another way there.
        if (at === good.length) list[at] = 'INSERT INTO child (t_id) VALUES (99)';
        const error = await db.batch(list.map((q) => db.prepare(q))).then(
          () => null,
          (e: Error) => e.message,
        );
        return {
          error,
          left: (await db.prepare('SELECT name, n FROM t ORDER BY id').all()).results,
        };
      });
      expect(r.value).toMatchObject({
        error: expect.stringMatching(/constraint failed/),
        left: [
          { name: 'a', n: 1 },
          { name: 'b', n: 2.5 },
        ],
      });
    }
  });

  it('one statement string with two statements in it is all or nothing too', async () => {
    await both(make);
    await same(async (db) => {
      const error = await db
        .prepare("INSERT INTO t (name) VALUES ('x'); INSERT INTO t (name) VALUES ('a')")
        .run()
        .then(
          () => null,
          (e: Error) => e.message,
        );
      return [error, (await db.prepare('SELECT name FROM t').all()).results];
    });
  });

  it('refuses the D1 calls the app does not use', async () => {
    await inCircle('compare', (db) => {
      expect(() => db.exec('SELECT 1')).toThrow(/not part of/);
      expect(() => db.withSession()).toThrow(/not part of/);
    });
  });
});

describe('016 FR-1664: migrations inside one object', () => {
  const schema = (db: D1Database) =>
    db
      .prepare(
        `SELECT type, name, tbl_name, sql FROM sqlite_schema
         WHERE name NOT LIKE '%\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%'
           AND name != 'd1_migrations' ORDER BY type, name`,
      )
      .all()
      .then((r) => r.results);

  it('FR-1664: all of them apply, and the schema is the same as on D1', async () => {
    expect(await migrateCircle('compare')).toEqual(env.TEST_MIGRATIONS.map((m) => m.name));
    const own = await inCircle('compare', (db) => schema(db));
    expect(own).toEqual(await schema(env.DB)); // tests/setup.ts migrated D1
    expect(own.length).toBeGreaterThan(30);
    expect(await migrateCircle('compare')).toEqual([]); // nothing waits a second time
  });

  it('FR-1664: a database at any earlier version catches up and keeps its rows', async () => {
    const T = '2026-01-01T00:00:00.000Z';
    const seed = [
      `INSERT INTO circle (id, recipient_name, time_zone, pin_hash, pin_salt, invite_token, created_at)
       VALUES ('c', 'Someone', 'UTC', 'h', 's', 'tok', '${T}')`,
      `INSERT INTO member (id, circle_id, name, name_key, is_admin, created_at)
       VALUES ('m', 'c', 'Omar', 'omar', 1, '${T}')`,
    ];
    const later = [
      `INSERT INTO care_item (id, circle_id, kind, created_at, created_by)
       VALUES ('i', 'c', 'medicine', '${T}', 'm')`,
      ...[1, 2].map(
        (v) => `INSERT INTO care_item_version
          (item_id, version, name, times, effective_from, changed_by, change)
          VALUES ('i', ${v}, 'Pills ${v}', '["08:00"]', '${T}', 'm', '${v === 1 ? 'add' : 'edit'}')`,
      ),
      `INSERT INTO dose_record
        (id, circle_id, item_id, scheduled_at, care_date, status, given_at, recorded_by, recorded_at)
        VALUES ('r', 'c', 'i', '${T}', '2026-01-01', 'given', '${T}', 'm', '${T}')`,
    ];
    const rows = (db: D1Database, tables: string[]) =>
      Promise.all(
        tables.map(
          async (t) => (await db.prepare(`SELECT * FROM ${t} ORDER BY rowid`).all()).results,
        ),
      );
    const want = await schema(env.DB);
    for (let at = 1; at < env.TEST_MIGRATIONS.length; at++) {
      const name = `from-${at}`;
      const tables = ['circle', 'member'];
      if (at >= 3) tables.push('care_item', 'care_item_version', 'dose_record');
      await migrateCircle(name, env.TEST_MIGRATIONS.slice(0, at));
      const before = await inCircle(name, async (db) => {
        await db.batch([...seed, ...(at >= 3 ? later : [])].map((q) => db.prepare(q)));
        return rows(db, tables);
      });
      expect(await migrateCircle(name)).toHaveLength(env.TEST_MIGRATIONS.length - at);
      const [after, now] = await inCircle(name, async (db) => [
        await rows(db, tables),
        await schema(db),
      ]);
      expect(now).toEqual(want);
      expect(after).toMatchObject(before); // new columns may be added, nothing old changes
    }
  });

  it('CK-1664: a migration that throws leaves the data and version, and another circle works', async () => {
    await migrateCircle('a');
    await inCircle('a', (db) =>
      db
        .prepare(
          `INSERT INTO circle (id, recipient_name, time_zone, pin_hash, pin_salt, invite_token, created_at)
           VALUES ('a', 'Someone', 'UTC', 'h', 's', 'tok', '2026-01-01T00:00:00.000Z')`,
        )
        .run(),
    );
    const state = (name: string) =>
      inCircle(name, async (db) => ({
        schema: await schema(db),
        circles: (await db.prepare('SELECT * FROM circle').all()).results,
        applied: (await db.prepare('SELECT name FROM d1_migrations ORDER BY id').raw()).flat(),
      }));
    const before = await state('a');
    const broken = [
      ...env.TEST_MIGRATIONS,
      { name: '9998_fine.sql', queries: ['ALTER TABLE circle ADD COLUMN extra TEXT'] },
      {
        name: '9999_broken.sql',
        queries: [
          "UPDATE circle SET recipient_name = 'lost'",
          'ALTER TABLE nope ADD COLUMN x TEXT',
        ],
      },
    ];
    await inCircle('a', (_db, storage) => {
      expect(() => migrateCircleDb(storage, broken)).toThrow(/nope/);
    });
    expect(await state('a')).toEqual(before);
    expect(await migrateCircle('b')).toHaveLength(env.TEST_MIGRATIONS.length);
    expect((await state('b')).circles).toEqual([]);
  });
});
