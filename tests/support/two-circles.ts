// 016 TG-1600: two families with a full chart each, made up through the app's own API.
//
// `own`: each family in its own database (D-048, the coming shape), every request run inside its
// object. `shared`: the same rows in one D1 database, which FR-1663 keeps as the second lock.
import { applyD1Migrations, env, reset } from 'cloudflare:test';
import { app } from '../../src/worker';
import { addConnection } from '../../src/worker/lib/agents';
import type { CircleRow, MemberRow } from '../../src/worker/lib/db';
import { setOutbound } from '../../src/worker/lib/outbound';
import { Phone, enterPin, freezeClock, PIN } from '../api/helpers';
import { inCircle, migrateCircle } from './circle-object';

export type Mode = 'own' | 'shared';

/** Doses are due at 08:00: 03:00Z for A (Karachi) and 04:00Z for B (Dubai). */
export const START = Date.parse('2026-12-06T02:00:00Z');
export const NOW = Date.parse('2026-12-06T04:30:00Z');
export const KEYS = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

/** A phone whose requests run where its family's data is. */
export class CirclePhone extends Phone {
  constructor(
    ip: string,
    /** The object holding the data, or null for the shared D1. */
    public where: string | null,
    public extra: Partial<typeof env> = {},
  ) {
    super(ip);
  }

  private at<T>(run: () => Promise<T>): Promise<T> {
    if (this.where === null) {
      this.env = { ...env, ...this.extra };
      return run();
    }
    return inCircle(this.where, (db) => {
      this.env = { ...env, DB: db, ...this.extra };
      return run();
    });
  }

  override req(method: string, path: string, body?: unknown, headers?: Record<string, string>) {
    return this.at(() => super.req(method, path, body, headers));
  }

  /** A form post, as the connect page sends. */
  form(path: string, fields: Record<string, string>) {
    return this.at(async () => {
      const res = await app.request(
        `https://care.test${path}`,
        {
          method: 'POST',
          headers: {
            Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams(fields).toString(),
        },
        this.env,
      );
      return { status: res.status, text: await res.text() };
    });
  }

  /** The same phone, signed in the same way, asking somewhere else. */
  copy(where = this.where) {
    const p = new CirclePhone(this.ip, where, this.extra);
    p.cookies = new Map(this.cookies);
    return p;
  }
}

/** Ids of one family's records, one per kind of request, so a probe never uses up another's. */
export interface Refs {
  memberId: string;
  spareId: string;
  requestId: string;
  editItem: string;
  stopItem: string;
  ringItem: string;
  openItem: string;
  allItems: [string, string];
  customItem: string;
  at: string;
  undoRecord: string;
  timeRecord: string;
  removeEntry: string;
  editEntry: string;
  removedEntry: string;
  connectionId: string;
  alarmId: string;
  chatId: string;
  endpoint: string;
}

export interface Family {
  /** In every name and note of this family, and in nobody else's. */
  mark: string;
  where: string | null;
  recipient: string;
  token: string;
  ticket: string;
  circleId: string;
  ownerId: string;
  owner: CirclePhone;
  member: CirclePhone;
  /** One sign-in per call, for a request that ends it. */
  spares: CirclePhone[];
  /** A phone waiting to be let in, and one that has only the invite link. */
  waiting: CirclePhone;
  visitor: CirclePhone;
  refs: Refs;
  /** Anything that gives this family away in an answer or an outgoing message. */
  secrets: string[];
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

export type Dump = { table: string; row: Record<string, unknown> }[];

export async function dump(db: D1Database): Promise<Dump> {
  const { results: tables } = await db
    .prepare(
      `SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name != 'd1_migrations' ORDER BY rowid`,
    )
    .all<{ name: string }>();
  // One batch: the isolation walk takes this snapshot several times per route.
  const all = await db.batch<Record<string, unknown>>(
    tables.map(({ name }) => db.prepare(`SELECT * FROM ${name} ORDER BY rowid`)),
  );
  return tables.flatMap(({ name }, i) => all[i]!.results.map((row) => ({ table: name, row })));
}

/** Every row of this family, or that names it, as text: compared before and after a request. */
export async function rowsOf(f: Family): Promise<string[]> {
  if (f.where !== null)
    return (await inCircle(f.where, (db) => dump(db))).map((r) => JSON.stringify(r));
  return (await dump(env.DB))
    .map((r) => JSON.stringify(r))
    .filter((r) => f.secrets.some((s) => r.includes(s)));
}

/** Telegram and the push services: everything sent, and both families' groups on the one bot. */
export function services(groups: () => { id: string; title: string }[] = () => []) {
  const sent: string[] = [];
  setOutbound(async (url, init) => {
    if (url.endsWith('/getUpdates'))
      return Response.json({
        ok: true,
        result: groups().map((g) => ({
          message: { chat: { id: Number(g.id), type: 'group', title: g.title } },
        })),
      });
    sent.push(`${url} ${typeof init?.body === 'string' ? init.body : ''}`);
    return url.includes('api.telegram.org')
      ? Response.json({ ok: true })
      : new Response(null, { status: 201 });
  });
  return sent;
}

const must = <T extends { status: number; text: string }>(r: T): T => {
  if (r.status >= 300) throw new Error(`the fixture could not be built: ${r.status} ${r.text}`);
  return r;
};

async function family(
  where: string,
  mark: string,
  zone: string,
  net: string,
  chatId: string,
  toNow: () => void,
): Promise<Family> {
  await migrateCircle(where);
  const phone = (n: number) => new CirclePhone(`${net}.${n}`, where);
  const recipient = `Dad ${mark}`;
  const owner = phone(1);
  const made = must(
    await owner.req('POST', '/api/setup', {
      setupCode: 'test-setup-code',
      recipientName: recipient,
      timeZone: zone,
      adminName: `Omar ${mark}`,
      pin: PIN,
    }),
  );
  const token = String(made.body.inviteUrl).split('/join/')[1]!;
  const ticketOf = async (p: Phone) => must(await enterPin(p, token)).body.joinTicket as string;
  const join = async (p: Phone, who: object) =>
    must(await p.req('POST', '/api/invite/join', { token, joinTicket: await ticketOf(p), ...who }))
      .body.memberId as string;

  const member = phone(2);
  const memberId = await join(member, { newName: `Ayesha ${mark}` });
  const spare = phone(3);
  const spareId = await join(spare, { newName: `Bilal ${mark}` });
  const spares = [spare];
  while (spares.length < 3) {
    const again = spare.copy();
    again.cookies.delete('cc_session');
    await join(again, { memberId: spareId });
    spares.push(again);
  }
  const waiting = phone(4);
  const requestId = must(
    await waiting.req('POST', '/api/invite/request', {
      token,
      joinTicket: await ticketOf(waiting),
      memberId,
    }),
  ).body.requestId as string;

  const add = async (name: string, more: object = {}) =>
    must(
      await owner.req('POST', '/api/schedule', {
        kind: 'medicine',
        name: `${name} ${mark}`,
        times: ['08:00'],
        ...more,
      }),
    ).body.id as string;
  const editItem = await add('Edit', { times: ['22:00'] });
  const stopItem = await add('Stop', { times: ['22:00'] });
  const [ringItem, openItem, all1, all2, undoItem, timeItem] = [
    await add('Ring'),
    await add('Open'),
    await add('Both'),
    await add('Also'),
    await add('Undo'),
    await add('Time'),
  ] as [string, string, string, string, string, string];
  const customItem = await add('Sugar', { kind: 'custom', unit: 'mg/dL', times: [] });

  toNow();
  const day = must(await owner.req('GET', '/api/today')).body.doses as {
    itemId: string;
    at: string;
  }[];
  const at = day.find((d) => d.itemId === ringItem)!.at;
  const give = async (itemId: string) =>
    must(await owner.req('POST', '/api/doses', { itemId, at, status: 'given' })).body.record
      .id as string;
  const urine = async () =>
    must(
      await owner.req('POST', '/api/measurements', {
        kind: 'urine',
        volumeMl: 200,
        note: `note ${mark}`,
      }),
    ).body.id as string;
  must(
    await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 130,
      diastolic: 80,
      note: `note ${mark}`,
    }),
  );
  must(
    await owner.req('POST', '/api/measurements', {
      kind: 'custom',
      itemId: customItem,
      value: 110,
      note: `note ${mark}`,
    }),
  );
  const removedEntry = await urine();
  must(await owner.req('DELETE', `/api/measurements/${removedEntry}`));
  must(
    await owner.req('PUT', '/api/emergency', {
      version: 0,
      info: { dob: '', allergies: `nuts ${mark}`, conditions: '', notes: '', contacts: [] },
    }),
  );
  const endpoint = `https://fcm.googleapis.com/fcm/send/${mark}`;
  must(await owner.req('POST', '/api/alerts/push/subscribe', { endpoint, keys: KEYS }));
  must(await owner.req('POST', '/api/alerts/telegram', { chatId, chatTitle: `Group ${mark}` }));

  const connectionId = crypto.randomUUID();
  const alarmId = crypto.randomUUID();
  const rows = await inCircle(where, async (db) => {
    const circle = (await db.prepare('SELECT * FROM circle').first<CircleRow>())!;
    const owns = (await db.prepare('SELECT * FROM member WHERE is_admin = 1').first<MemberRow>())!;
    await db.prepare('UPDATE circle SET agents_enabled = 1').run();
    await addConnection(db, {
      id: connectionId,
      clientId: `client-${mark}`,
      clientName: `Claude ${mark}`,
      member: owns,
      circle,
    });
    // 019: a call for help nobody has answered, sent as often as it is sent.
    await db
      .prepare(
        `INSERT INTO help_alarm (id, circle_id, member_id, source, reason, raised_at, sends, last_sent_at)
         VALUES (?1, ?2, ?3, 'button', ?4, ?5, 10, ?5)`,
      )
      .bind(alarmId, circle.id, owns.id, `fell ${mark}`, at)
      .run();
    return { circle, owns };
  });
  const refs: Refs = {
    memberId,
    spareId,
    requestId,
    editItem,
    stopItem,
    ringItem,
    openItem,
    allItems: [all1, all2],
    customItem,
    at,
    undoRecord: await give(undoItem),
    timeRecord: await give(timeItem),
    removeEntry: await urine(),
    editEntry: await urine(),
    removedEntry,
    connectionId,
    alarmId,
    chatId,
    endpoint,
  };
  const ids = JSON.stringify(await inCircle(where, (db) => dump(db))).match(UUID) ?? [];
  const visitor = phone(5);
  return {
    mark,
    where,
    recipient,
    token,
    ticket: await ticketOf(visitor),
    circleId: rows.circle.id,
    ownerId: rows.owns.id,
    owner,
    member,
    spares,
    waiting,
    visitor,
    refs,
    secrets: [...new Set([mark, token, chatId, ...ids])],
  };
}

/** The one-circle rule of 0001 lifted, for this fixture only: D-048 keeps it in the app. */
const RULE = 'UNIQUE CHECK (singleton = 1)';
const withoutRule = () => {
  let found = 0;
  const list = env.TEST_MIGRATIONS.map((m) => ({
    ...m,
    queries: m.queries.map((q) => {
      if (q.includes(RULE)) found++;
      return q.replace(RULE, '');
    }),
  }));
  if (found !== 1) throw new Error('the one-circle rule moved: fix this fixture');
  return list;
};

export async function twoCircles(mode: Mode) {
  let t = START;
  const forward = freezeClock(START);
  const to = (when: number) => {
    forward(when - t);
    t = when;
  };
  const chats = [
    { id: '-1001111111', title: 'Group ALFA' },
    { id: '-1002222222', title: 'Group BRAVO' },
  ] as const;
  await reset();
  const sent = services(() => [...chats]);
  const build = async (where: string, mark: string, zone: string, net: string, chat: string) => {
    to(START);
    return family(where, mark, zone, net, chat, () => to(NOW));
  };
  const a = await build('a', 'ALFA', 'Asia/Karachi', '203.0.113', chats[0].id);
  const b = await build('b', 'BRAVO', 'Asia/Dubai', '198.51.100', chats[1].id);

  if (mode === 'shared') {
    const rows = [
      ...(await inCircle('a', (db) => dump(db))),
      ...(await inCircle('b', (db) => dump(db))),
    ];
    await applyD1Migrations(env.DB, withoutRule());
    await env.DB.batch([
      env.DB.prepare('PRAGMA defer_foreign_keys = ON'),
      ...rows.map(({ table, row }) =>
        env.DB.prepare(
          // The lockout counters are deployment-wide keys: both families have the same ones.
          `INSERT ${table === 'pin_attempt' ? 'OR IGNORE ' : ''}INTO ${table}
             (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row)
               .map(() => '?')
               .join(', ')})`,
        ).bind(...Object.values(row)),
      ),
    ]);
    for (const f of [a, b]) {
      f.where = null;
      for (const p of [f.owner, f.member, ...f.spares, f.waiting, f.visitor]) p.where = null;
    }
  }
  sent.length = 0;
  return { a, b, sent, to };
}

/** The same shape with ids nobody has. */
export function madeUp(like: Refs): Refs {
  const id = () => crypto.randomUUID();
  return {
    memberId: id(),
    spareId: id(),
    requestId: id(),
    editItem: id(),
    stopItem: id(),
    ringItem: id(),
    openItem: id(),
    allItems: [id(), id()],
    customItem: id(),
    at: like.at,
    undoRecord: id(),
    timeRecord: id(),
    removeEntry: id(),
    editEntry: id(),
    removedEntry: id(),
    connectionId: id(),
    alarmId: crypto.randomUUID(),
    chatId: '-1009999999',
    endpoint: 'https://fcm.googleapis.com/fcm/send/nobody',
  };
}
