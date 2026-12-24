// 007: what the service worker does with an alert's buttons, and with a replaced subscription.
import { afterEach, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'https://care.test';
type Handler = (event: Record<string, unknown>) => void;

afterEach(() => vi.unstubAllGlobals());

/** public/sw.js with a stand-in browser. `ok` is how the server answers, null when offline. */
async function worker(ok: boolean | null = true) {
  vi.resetModules();
  const on: Record<string, Handler> = {};
  const sent: [string, unknown][] = [];
  const shown: { title: string; options: NotificationOptions & { actions?: unknown } }[] = [];
  const openWindow = vi.fn(async () => null);
  const subscribe = vi.fn<(options: unknown) => Promise<unknown>>(async () =>
    subscription('renewed'),
  );
  vi.stubGlobal('caches', { open: async () => ({}), keys: async () => [] });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    sent.push([path, JSON.parse(String(init.body))]);
    if (ok === null) throw new TypeError('no network');
    return new Response(null, { status: ok ? 200 : 401 });
  });
  vi.stubGlobal('self', {
    location: { origin: ORIGIN },
    addEventListener: (name: string, fn: Handler) => (on[name] = fn),
    skipWaiting: () => {},
    clients: { matchAll: async () => [], openWindow, claim: async () => {} },
    registration: {
      showNotification: async (title: string, options: NotificationOptions) =>
        void shown.push({ title, options }),
      pushManager: { subscribe },
    },
  });
  // @ts-expect-error a plain script with no exports
  await import('../../public/sw.js');
  const run = async (name: string, event: Record<string, unknown>) => {
    const later: Promise<unknown>[] = [];
    on[name]!({ ...event, waitUntil: (p: Promise<unknown>) => later.push(p) });
    await Promise.all(later);
  };
  return { run, sent, shown, openWindow, subscribe };
}

const subscription = (id: string) => ({
  endpoint: `https://push.example/${id}`,
  options: { userVisibleOnly: true, applicationServerKey: 'key' },
  toJSON: () => ({
    endpoint: `https://push.example/${id}`,
    keys: { p256dh: `p-${id}`, auth: `a-${id}` },
  }),
});

const DOSES = [
  { itemId: 'pill', at: '2026-12-24T13:00:00.000Z' },
  { itemId: 'insulin', at: '2026-12-24T13:00:00.000Z' },
];

describe('CK-606 the buttons on an alert', () => {
  /** Show an alert, then tap one of its buttons (or, with '', the alert itself). */
  async function tapped(action: string, ok: boolean | null) {
    const w = await worker(ok);
    const alert = { title: 'Dose due', body: 'Pills', doses: DOSES };
    await w.run('push', { data: { json: () => alert } });
    const { options } = w.shown[0]!;
    const close = vi.fn();
    await w.run('notificationclick', { action, notification: { data: options.data, close } });
    expect(close).toHaveBeenCalledOnce();
    return { ...w, options };
  }

  it('FR-606: a dose alert offers Snooze and End, and they act without opening the app', async () => {
    for (const action of ['snooze', 'end']) {
      const w = await tapped(action, true);
      expect(w.options.actions).toEqual([
        { action: 'snooze', title: 'Snooze 10 min' },
        { action: 'end', title: 'End alarm' },
      ]);
      expect(w.sent).toEqual(DOSES.map((d) => [`/api/alerts/${action}`, d]));
      expect(w.openWindow).not.toHaveBeenCalled();
    }
  });

  it('FR-606: tapping the alert opens the app and changes nothing', async () => {
    const w = await tapped('', true);
    expect(w.sent).toEqual([]);
    expect(w.openWindow).toHaveBeenCalledWith('/');
  });

  it('FR-606: signed out or offline, the app opens so the person can act there', async () => {
    for (const ok of [false, null]) {
      const w = await tapped('snooze', ok);
      expect(w.openWindow).toHaveBeenCalledWith('/');
    }
  });

  it('FR-606: an alert that is not about a dose has no buttons', async () => {
    const w = await worker();
    await w.run('push', { data: { json: () => ({ title: 'Test alert', body: 'It works' }) } });
    expect(w.shown[0]!.options.actions).toEqual([]);
  });
});

describe('CK-611 the browser replaces a subscription', () => {
  const added = (id: string) => [
    '/api/alerts/push/subscribe',
    { endpoint: `https://push.example/${id}`, keys: { p256dh: `p-${id}`, auth: `a-${id}` } },
  ];
  const dropped = ['/api/alerts/push/unsubscribe', { endpoint: 'https://push.example/old' }];

  it('FR-611: the new one is registered, then the old one dropped', async () => {
    const w = await worker();
    await w.run('pushsubscriptionchange', {
      oldSubscription: subscription('old'),
      newSubscription: subscription('new'),
    });
    expect(w.sent).toEqual([added('new'), dropped]);
  });

  it('FR-611: with only the old one given, a new one is made from its options', async () => {
    const w = await worker();
    const old = subscription('old');
    await w.run('pushsubscriptionchange', { oldSubscription: old });
    expect(w.subscribe).toHaveBeenCalledWith(old.options);
    expect(w.sent).toEqual([added('renewed'), dropped]);
  });

  it('FR-611: a new one with the same address is not dropped again', async () => {
    const w = await worker();
    await w.run('pushsubscriptionchange', {
      oldSubscription: subscription('old'),
      newSubscription: subscription('old'),
    });
    expect(w.sent).toEqual([added('old')]);
  });
});
