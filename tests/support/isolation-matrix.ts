// 016 TG-1600 (NFR-1601): how each route is tried by one family against the other. A route with no
// entry here fails tests/api/isolation.test.ts.
import type { Family, Refs } from './two-circles';
import { KEYS } from './two-circles';

export interface Call {
  method: string;
  path: string;
  body?: unknown;
  /** A form post (the connect page) instead of JSON. */
  form?: Record<string, string>;
  headers?: Record<string, string>;
}

/** Known gaps, each with why. They are marked here and fixed by the task named, not in TG-1600. */
export const REASONS = {
  firstCircle:
    'getCircle reads the first circle in the database, so a second family is given the first ' +
    "one's. One database per circle removes it (FR-1660); TG-1611 takes the circle from the session.",
  sharedEndpoint:
    'push_subscription.endpoint is unique across the whole table, so subscribing an address the ' +
    'other family has takes its row. One database per circle removes it (FR-1660).',
  groupPicker:
    'the one Telegram bot lists every group it was added to, whichever family owns it. A database ' +
    'per circle does not help: FR-1622 (TG-1604) replaces the list with a one-time code.',
  anyGroup:
    'any group id is accepted, so one family can connect the other one’s group and message it. ' +
    'FR-1622 (TG-1604): a one-time code, and a group belongs to one circle in the directory.',
} as const;
export type Reason = keyof typeof REASONS;

export interface Probe {
  /** Whose phone of the asking family. A `spare` is signed in once per call. */
  as?: 'owner' | 'member' | 'spare' | 'waiting' | 'visitor';
  /** The request, with the ids of `r`. It is sent with made-up ids, the other family's, then its own. */
  send: (r: Refs, me: Family) => Call;
  /** No id in it: only sent once, as itself. */
  plain?: true;
  /** What its own ids answer, to prove the request is a good one. Any 2xx when unset. */
  answers?: number;
  /** Needs no session: what stands in for it, or nothing. */
  open?: true;
  /** Needs the OAuth library, which is stood in for. */
  oauth?: true;
  /** Needs Google sign-in turned on (018). */
  google?: true;
  /** Needs Speak set up (017); its company is stood in for. */
  speech?: true;
  /** Needs Companion's key (019). Its voice is never reached here. */
  companion?: true;
  /** Known to fail with each family in its own database. */
  own?: Reason;
  /** Known to fail in one shared database: for A asking about B, and for B (the second row) about A. */
  shared?: { a?: Reason; b?: Reason };
}

const get = (path: string): Call => ({ method: 'GET', path });
const post = (path: string, body: unknown = {}): Call => ({ method: 'POST', path, body });
const second = { b: 'firstCircle' } as const;

/** Middleware, not routes. Anything else registered for every method needs an entry. */
export const MIDDLEWARE = new Set(
  [
    '/api/*',
    ...['members', 'circle', 'schedule', 'measurements', 'alerts', 'history', 'trends'].map(
      (n) => `/api/${n}/*`,
    ),
    ...['report', 'export', 'emergency', 'agents', 'speech', 'companion', 'e2e/clock'].map(
      (n) => `/api/${n}/*`,
    ),
  ].map((path) => `ALL ${path}`),
);

/**
 * Tried in this order against one pair of families, so an entry that ends something others need
 * (the PIN, the group, a subscription) comes after them.
 */
export const MATRIX: Record<string, Probe> = {
  // 014's page. `ALL /oauth/*` also stands in front of the two pages; it answers 404 itself.
  'ALL /oauth/*': { plain: true, open: true, answers: 404, send: () => get('/oauth/other') },
  'GET /oauth/authorize': {
    plain: true,
    open: true,
    oauth: true,
    send: () => get('/oauth/authorize'),
    shared: second,
  },
  'POST /oauth/authorize': {
    open: true,
    oauth: true,
    // The page's "as" is a member id: another one's is refused, whoever's it is.
    send: (r, me) => ({
      method: 'POST',
      path: '/oauth/authorize',
      form: { handle: 'h', decision: 'approve', as: r === me.refs ? me.ownerId : r.memberId },
    }),
    answers: 302,
    // In a shared table the new connection is a member of one circle and the chart of another.
    shared: second,
  },

  'GET /api/health': { plain: true, open: true, send: () => get('/api/health') },
  'GET /api/setup/status': { plain: true, open: true, send: () => get('/api/setup/status') },
  'POST /api/setup': {
    plain: true,
    open: true,
    answers: 409,
    send: (_r, me) =>
      post('/api/setup', {
        setupCode: 'test-setup-code',
        recipientName: me.recipient,
        timeZone: 'UTC',
        adminName: 'X',
        pin: '135791',
      }),
  },

  // Signed out: the invite token names its own circle, so only ids beside it can be foreign.
  'POST /api/invite/lookup': {
    plain: true,
    open: true,
    as: 'visitor',
    send: (_r, me) => post('/api/invite/lookup', { token: me.token }),
  },
  'POST /api/invite/pin': {
    plain: true,
    open: true,
    as: 'visitor',
    send: (_r, me) => post('/api/invite/pin', { token: me.token, pin: '482915' }),
  },
  'POST /api/invite/join': {
    open: true,
    as: 'member',
    send: (r, me) =>
      post('/api/invite/join', { token: me.token, joinTicket: me.ticket, memberId: r.memberId }),
  },
  'POST /api/invite/request': {
    open: true,
    as: 'visitor',
    send: (r, me) =>
      post('/api/invite/request', { token: me.token, joinTicket: me.ticket, memberId: r.memberId }),
  },
  'POST /api/invite/request/check': {
    open: true,
    as: 'waiting',
    send: (r, me) => post('/api/invite/request/check', { token: me.token, requestId: r.requestId }),
  },
  'POST /api/invite/owner': {
    open: true,
    as: 'visitor',
    send: (r, me) =>
      post('/api/invite/owner', {
        token: me.token,
        joinTicket: me.ticket,
        memberId: r === me.refs ? me.ownerId : r.memberId,
        setupCode: 'test-setup-code',
      }),
  },

  'GET /api/me': { plain: true, send: () => get('/api/me'), shared: second },
  'POST /api/logout': {
    as: 'spare',
    send: (r) => post('/api/logout', { endpoint: r.endpoint }),
  },

  // 018, with the rest below. Here because this phone leaves the family next.
  'DELETE /api/google/link': {
    as: 'member',
    plain: true,
    google: true,
    send: () => ({ method: 'DELETE', path: '/api/google/link' }),
  },
  'GET /api/members': { plain: true, send: () => get('/api/members'), shared: second },
  'GET /api/members/requests': {
    plain: true,
    send: () => get('/api/members/requests'),
    shared: second,
  },
  'POST /api/members/requests/:id': {
    send: (r) => post(`/api/members/requests/${r.requestId}`, { letIn: true }),
    shared: second,
  },
  'PATCH /api/members/:id': {
    send: (r) => ({
      method: 'PATCH',
      path: `/api/members/${r.memberId}`,
      body: { isAdmin: true },
    }),
    shared: second,
  },
  'POST /api/members/leave': {
    plain: true,
    as: 'member',
    send: () => post('/api/members/leave'),
    shared: second,
  },
  'DELETE /api/members/:id': {
    send: (r) => ({ method: 'DELETE', path: `/api/members/${r.spareId}` }),
    shared: second,
  },

  'GET /api/circle/invite': { plain: true, send: () => get('/api/circle/invite'), shared: second },
  'POST /api/circle/invite/rotate': {
    plain: true,
    send: () => post('/api/circle/invite/rotate'),
    shared: second,
  },

  'GET /api/schedule': { plain: true, send: () => get('/api/schedule'), shared: second },
  'GET /api/schedule/changes': {
    plain: true,
    send: () => get('/api/schedule/changes'),
    shared: second,
  },
  'POST /api/schedule': {
    plain: true,
    send: () => post('/api/schedule', { kind: 'medicine', name: 'New', times: ['23:00'] }),
    shared: second,
  },
  'PUT /api/schedule/:id': {
    send: (r) => ({
      method: 'PUT',
      path: `/api/schedule/${r.editItem}`,
      body: { version: 1, name: 'Edited', times: ['22:30'] },
    }),
    shared: second,
  },
  'DELETE /api/schedule/:id': {
    send: (r) => ({
      method: 'DELETE',
      path: `/api/schedule/${r.stopItem}`,
      body: { version: 1 },
    }),
    shared: second,
  },

  'POST /api/measurements': {
    send: (r) => post('/api/measurements', { kind: 'custom', itemId: r.customItem, value: 120 }),
    shared: second,
  },
  // 017. Turned on first: the next two answer `speech_off` until then.
  'POST /api/circle/speech': {
    plain: true,
    speech: true,
    send: () => post('/api/circle/speech', { on: true }),
    shared: second,
  },
  'POST /api/speech/read': {
    plain: true,
    speech: true,
    send: () => post('/api/speech/read', { text: 'urine 200 ml' }),
    shared: second,
  },
  'POST /api/speech/save': {
    speech: true,
    send: (r) =>
      post('/api/speech/save', {
        requestId: crypto.randomUUID(),
        entries: [{ kind: 'custom', itemId: r.customItem, value: 121, takenAt: r.at }],
      }),
    shared: second,
  },
  // 004 FR-352.
  'POST /api/circle/urine-amounts': {
    plain: true,
    send: () => post('/api/circle/urine-amounts', { amounts: [150, 250, 350, 500] }),
    shared: second,
  },
  // 019. Turned on first: Get help and Talk answer `companion_off` until then.
  'POST /api/circle/companion': {
    plain: true,
    companion: true,
    send: () => post('/api/circle/companion', { on: true, paidPlan: true, number: '115' }),
    shared: second,
  },
  'GET /api/companion': {
    plain: true,
    companion: true,
    send: () => get('/api/companion'),
    shared: second,
  },
  'POST /api/companion/help/:id/answer': {
    companion: true,
    send: (r) => post(`/api/companion/help/${r.alarmId}/answer`),
    shared: second,
  },
  'POST /api/companion/help': {
    plain: true,
    companion: true,
    send: () => post('/api/companion/help', { reason: 'fell' }),
    shared: second,
  },
  // No voice in it: the conversation itself is in companion.test.ts.
  'GET /api/companion/talk': {
    plain: true,
    companion: true,
    answers: 426,
    send: () => get('/api/companion/talk'),
  },
  'DELETE /api/measurements/:id': {
    send: (r) => ({ method: 'DELETE', path: `/api/measurements/${r.removeEntry}` }),
    shared: second,
  },
  'POST /api/measurements/:id/restore': {
    send: (r) => post(`/api/measurements/${r.removedEntry}/restore`),
    shared: second,
  },
  'PUT /api/measurements/:id': {
    send: (r) => ({
      method: 'PUT',
      path: `/api/measurements/${r.editEntry}`,
      body: { kind: 'urine', volumeMl: 300 },
    }),
    shared: second,
  },

  'POST /api/alerts/snooze': {
    send: (r) => post('/api/alerts/snooze', { itemId: r.ringItem, at: r.at }),
    shared: second,
  },
  'POST /api/alerts/end': {
    send: (r) => post('/api/alerts/end', { itemId: r.ringItem, at: r.at }),
    shared: second,
  },
  'GET /api/alerts/settings': {
    plain: true,
    send: () => get('/api/alerts/settings'),
    shared: second,
  },
  'POST /api/alerts/summary': {
    plain: true,
    send: () => post('/api/alerts/summary', { hour: 20 }),
    shared: second,
  },
  'POST /api/alerts/bp-limit': {
    plain: true,
    send: () => post('/api/alerts/bp-limit', { systolic: 180, diastolic: 110 }),
    shared: second,
  },
  'GET /api/alerts/telegram/groups': {
    plain: true,
    send: () => get('/api/alerts/telegram/groups'),
    own: 'groupPicker',
    shared: { a: 'groupPicker', b: 'groupPicker' },
  },
  'POST /api/alerts/telegram': {
    send: (r) => post('/api/alerts/telegram', { chatId: r.chatId, chatTitle: 'Family' }),
    own: 'anyGroup',
    shared: { a: 'anyGroup', b: 'anyGroup' },
  },
  'POST /api/alerts/test-all': {
    plain: true,
    send: () => post('/api/alerts/test-all'),
    shared: second,
  },
  'POST /api/alerts/push/test': { plain: true, send: () => post('/api/alerts/push/test') },
  'DELETE /api/alerts/telegram': {
    plain: true,
    send: () => ({ method: 'DELETE', path: '/api/alerts/telegram' }),
    shared: second,
  },
  'POST /api/alerts/push/unsubscribe': {
    send: (r) => post('/api/alerts/push/unsubscribe', { endpoint: r.endpoint }),
  },

  // In a shared database B gets A's counts here too (firstCircle), and its health check A's sweep.
  // Neither answer has a name or an id in it, so this test cannot see it.
  'GET /api/history': { plain: true, send: () => get('/api/history') },
  'GET /api/history/activity': {
    send: (r) => get(`/api/history/activity?item=${r.openItem}&who=${r.memberId}`),
    shared: second,
  },
  'GET /api/history/:date': {
    plain: true,
    send: () => get('/api/history/2026-12-06'),
    shared: second,
  },
  'GET /api/trends': { plain: true, send: () => get('/api/trends?days=7'), shared: second },
  'GET /api/report': {
    plain: true,
    send: () => get('/api/report?from=2026-12-06&to=2026-12-06'),
    shared: second,
  },
  'GET /api/report/medicines': {
    plain: true,
    send: () => get('/api/report/medicines'),
    shared: second,
  },
  'GET /api/export': { plain: true, send: () => get('/api/export'), shared: second },
  'GET /api/emergency': { plain: true, send: () => get('/api/emergency'), shared: second },
  'PUT /api/emergency': {
    plain: true,
    send: () => ({
      method: 'PUT',
      path: '/api/emergency',
      body: {
        version: 1,
        info: { dob: '', allergies: 'none', conditions: '', notes: '', contacts: [] },
      },
    }),
    shared: second,
  },
  // 018: no id in any of these. Whose account it is comes from a signed cookie; one linked in the
  // other family is tried in isolation.test.ts ("a Google account").
  'ALL /auth/google/*': {
    plain: true,
    open: true,
    google: true, // it only adds headers: any other address is the app's page
    send: () => get('/auth/google/other'),
  },
  'GET /auth/google/start': {
    plain: true,
    open: true,
    google: true,
    answers: 302,
    send: () => get('/auth/google/start'),
  },
  'GET /auth/google/callback': {
    plain: true,
    open: true,
    google: true,
    answers: 302,
    send: () => get('/auth/google/callback?code=x&state=x'),
  },
  'ALL /api/google/*': {
    plain: true,
    open: true,
    google: true,
    answers: 404,
    send: () => get('/api/google/other'),
  },
  'GET /api/google/finish': {
    plain: true,
    open: true,
    google: true,
    answers: 302,
    send: () => get('/api/google/finish'),
  },
  // 400: no account has just come back from Google.
  'GET /api/google/pending': {
    plain: true,
    google: true,
    answers: 400,
    send: () => get('/api/google/pending'),
  },
  'POST /api/google/link': {
    plain: true,
    google: true,
    answers: 400,
    send: () => post('/api/google/link'),
  },
  'POST /api/google/cancel': {
    plain: true,
    google: true,
    send: () => post('/api/google/cancel'),
  },
  'POST /api/timings': {
    plain: true,
    send: () => post('/api/timings', { timings: [{ name: 'care:boot', ms: 5 }] }),
  },
  'GET /api/agents': { plain: true, send: () => get('/api/agents'), shared: second },
  'POST /api/agents/setting': {
    plain: true,
    send: () => post('/api/agents/setting', { enabled: false }),
    shared: second,
  },
  'DELETE /api/agents/:id': {
    send: (r) => ({ method: 'DELETE', path: `/api/agents/${r.connectionId}` }),
    shared: second,
  },
  'POST /api/e2e/clock': {
    plain: true,
    open: true,
    answers: 404,
    send: () => post('/api/e2e/clock', { now: null }),
  },

  'GET /api/today': { plain: true, send: () => get('/api/today'), shared: second },
  'POST /api/doses': {
    send: (r) => post('/api/doses', { itemId: r.openItem, at: r.at, status: 'given' }),
    shared: second,
  },
  'POST /api/doses/all': {
    send: (r) =>
      post('/api/doses/all', { doses: r.allItems.map((itemId) => ({ itemId, at: r.at })) }),
    shared: second,
  },
  'POST /api/doses/:id/undo': {
    send: (r) => post(`/api/doses/${r.undoRecord}/undo`),
    shared: second,
  },
  'POST /api/doses/:id/time': {
    send: (r) => post(`/api/doses/${r.timeRecord}/time`, { givenAt: r.at }),
    shared: second,
  },

  // Last: a new PIN ends sign-ins and assistant connections.
  'POST /api/circle/pin': {
    plain: true,
    send: (_r, me) => post('/api/circle/pin', { newPin: '482916', endpoint: me.refs.endpoint }),
    shared: second,
  },
  // After everything: in a shared table it takes the other family's row for good.
  'POST /api/alerts/push/subscribe': {
    send: (r) => post('/api/alerts/push/subscribe', { endpoint: r.endpoint, keys: KEYS }),
    shared: { a: 'sharedEndpoint', b: 'sharedEndpoint' },
  },

  // The upgrade itself is in isolation.test.ts ("live updates").
  'GET /api/live': { plain: true, answers: 426, send: () => get('/api/live') },
};
