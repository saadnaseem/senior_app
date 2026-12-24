// 016 TG-1610 (D-048, a trial): one circle's own database. D1's calls over a Durable Object's
// SQLite, so today's queries run unchanged inside the object. Nothing in the app uses it yet: the
// app still runs on D1.

/** The part of a Durable Object's storage this needs. */
export type CircleStorage = Pick<DurableObjectStorage, 'sql' | 'transactionSync'>;

export interface CircleMigration {
  name: string;
  queries: string[];
}

type Value = string | number | null | ArrayBuffer;
type Row = Record<string, unknown>;

/** Binds as D1 does: true is 1, a number JSON cannot hold is NULL, anything unknown is refused. */
function toValue(v: unknown): Value {
  if (v === null || typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof ArrayBuffer) return v;
  if (ArrayBuffer.isView(v))
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice().buffer;
  if (Array.isArray(v)) return new Uint8Array(v as number[]).buffer;
  throw new Error(`D1_TYPE_ERROR: Type '${typeof v}' not supported for value '${String(v)}'`);
}

/** Errors read like D1's, which `isUniqueViolation` and the logs rely on. */
function d1Error(err: unknown): Error {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(`D1_ERROR: ${message}`, { cause: err });
}

interface Ran {
  columns: string[];
  rows: unknown[][];
  meta: D1Meta & Record<string, unknown>;
}

/** Runs one statement now. Call it inside `transactionSync`. */
function exec(sql: SqlStorage, query: string, values: Value[]): Ran {
  const counts = () =>
    sql
      .exec<{
        n: number;
        id: number;
      }>('SELECT total_changes() AS n, last_insert_rowid() AS id')
      .one();
  const sizeBefore = sql.databaseSize;
  const before = counts();
  const cursor = sql.exec(query, ...values);
  const columns = cursor.columnNames;
  const rows = [...cursor.raw()].map((r) =>
    r.map((v) => (v instanceof ArrayBuffer ? [...new Uint8Array(v)] : v)),
  );
  const after = counts();
  const size = sql.databaseSize;
  const changes = after.n - before.n;
  return {
    columns,
    rows,
    meta: {
      duration: 0, // the object's clock stands still while SQLite runs
      changes,
      last_row_id: after.id,
      changed_db: changes !== 0 || after.id !== before.id || size !== sizeBefore,
      size_after: size,
      rows_read: cursor.rowsRead,
      rows_written: cursor.rowsWritten,
    },
  };
}

const toObjects = ({ columns, rows }: Ran): Row[] =>
  rows.map((r) => Object.fromEntries(columns.map((name, i) => [name, r[i]])));

const toResult = (ran: Ran) => ({
  success: true as const,
  meta: ran.meta,
  results: toObjects(ran),
});

class Statement {
  constructor(
    private readonly storage: CircleStorage,
    readonly query: string,
    readonly values: Value[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new Statement(this.storage, this.query, values.map(toValue));
  }

  private ran(): Ran {
    try {
      return this.storage.transactionSync(() => exec(this.storage.sql, this.query, this.values));
    } catch (err) {
      throw d1Error(err);
    }
  }

  async all() {
    return toResult(this.ran());
  }

  async run() {
    return toResult(this.ran());
  }

  async first(column?: string) {
    const row = toObjects(this.ran())[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
    return row[column];
  }

  async raw(options?: { columnNames?: boolean }) {
    const { columns, rows } = this.ran();
    return options?.columnNames ? [columns, ...rows] : rows;
  }
}

const unsupported = (name: string) => () => {
  throw new Error(`${name} is not part of a circle's database`);
};

/** The stand-in: `prepare`, `bind`, `first`, `all`, `run`, `raw` and `batch`, as D1 answers them. */
export function circleDb(storage: CircleStorage): D1Database {
  return {
    prepare: (query: string) => new Statement(storage, query),
    /** All or nothing: the first failure undoes every statement before it. */
    async batch(statements: Statement[]) {
      if (!statements.length) throw d1Error('No SQL statements detected.');
      try {
        return storage.transactionSync(() =>
          statements.map((s) => toResult(exec(storage.sql, s.query, s.values))),
        );
      } catch (err) {
        throw d1Error(err);
      }
    },
    exec: unsupported('exec'),
    dump: unsupported('dump'),
    withSession: unsupported('withSession'),
  } as unknown as D1Database;
}

/**
 * FR-1664: brings one circle's database up to date before it answers, and returns what it applied.
 * All waiting migrations are one transaction, so a failure leaves the data and version as they were.
 * Same bookkeeping table as `wrangler d1 migrations`.
 */
export function migrateCircleDb(storage: CircleStorage, migrations: CircleMigration[]): string[] {
  const { sql } = storage;
  return storage.transactionSync(() => {
    sql.exec(`CREATE TABLE IF NOT EXISTS d1_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE,
      applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`);
    const done = new Set(
      [...sql.exec<{ name: string }>('SELECT name FROM d1_migrations')].map((r) => r.name),
    );
    const waiting = migrations.filter((m) => !done.has(m.name));
    for (const m of waiting) {
      for (const q of m.queries) sql.exec(q);
      sql.exec('INSERT INTO d1_migrations (name) VALUES (?)', m.name);
    }
    return waiting.map((m) => m.name);
  });
}
