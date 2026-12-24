import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorScreen } from '../../src/web/components/ErrorScreen';
import { RETRY_MS, shouldReload } from '../../src/web/update';

afterEach(() => vi.unstubAllGlobals());

describe('CK-293 error screen (IMP-256)', () => {
  it('FR-293: a child that throws leaves words, a Reload button and the tab bar', () => {
    const child = createElement('p', null, 'the screen');
    const screen = new ErrorScreen({ path: '/history', children: child });
    expect(screen.render()).toBe(child);
    // What React does when a child throws while drawing.
    screen.state = ErrorScreen.getDerivedStateFromError();
    const html = renderToStaticMarkup(screen.render() as ReactElement);
    expect(html).toContain('Something went wrong');
    expect(html).toMatch(/<button[^>]*>Reload<\/button>/);
    expect(html).toContain('aria-label="Main"');
    expect(html).toMatch(/href="\/history" aria-current="page"/);
  });
});

describe('CK-294 an OK answer with no JSON (IMP-256)', () => {
  it.each(['GET', 'POST'])('FR-294: %s answered 200 with a web page fails', async (method) => {
    vi.resetModules();
    const { api, shown, isWriting } = await import('../../src/web/api');
    vi.stubGlobal('fetch', async () => new Response('<html>Sign in to Wi-Fi</html>'));
    await expect(api(method, '/api/today')).rejects.toMatchObject({ code: 'server_error' });
    expect(shown('/api/today')).toBeNull();
    expect(isWriting()).toBe(false);
  });
});

describe('CK-215 when an open app may reload itself (IMP-257)', () => {
  const calm = { sheetOpen: false, dirty: false, writing: false };
  const T = 1_000_000_000;
  it('NFR-215: only for another build, and only with both builds known', () => {
    expect(shouldReload('a', 'b', calm, null, T)).toBe(true);
    expect(shouldReload('a', 'a', calm, null, T)).toBe(false);
    expect(shouldReload('a', null, calm, null, T)).toBe(false); // offline
    expect(shouldReload(null, 'b', calm, null, T)).toBe(false); // the dev server's page
  });
  it.each(['sheetOpen', 'dirty', 'writing'] as const)('NFR-215: never while %s', (k) => {
    expect(shouldReload('a', 'b', { ...calm, [k]: true }, null, T)).toBe(false);
  });
  it('NFR-215: a mismatch that stays never loops', () => {
    expect(shouldReload('a', 'b', calm, { build: 'b', at: T - 1_000 }, T)).toBe(false);
    expect(shouldReload('a', 'b', calm, { build: 'b', at: T - RETRY_MS }, T)).toBe(true);
    expect(shouldReload('a', 'c', calm, { build: 'b', at: T - 1_000 }, T)).toBe(true);
  });
});

/** A browser with push, whose subscribe call to the server answers `status`. */
async function pushBrowser(status: number | 'offline', had = false) {
  vi.resetModules();
  const sub = {
    endpoint: 'https://fcm.googleapis.com/x',
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn(async () => {
      current = null;
      return true;
    }),
  };
  let current: typeof sub | null = had ? sub : null;
  const reg = {
    pushManager: {
      getSubscription: async () => current,
      subscribe: async () => (current = sub),
    },
  };
  const Notification = { permission: 'granted', requestPermission: async () => 'granted' };
  vi.stubGlobal('Notification', Notification);
  vi.stubGlobal('window', { PushManager: class {}, Notification, addEventListener() {} });
  vi.stubGlobal('navigator', {
    userAgent: 'Android',
    serviceWorker: {
      register: async () => reg,
      ready: Promise.resolve(reg),
      getRegistration: async () => reg,
    },
  });
  const fetch = vi.fn(async () => {
    if (status === 'offline') throw new TypeError('no network');
    return Response.json(status === 200 ? { ok: true } : { error: {} }, { status });
  });
  vi.stubGlobal('fetch', fetch);
  return { push: await import('../../src/web/push'), sub, fetch };
}

describe('CK-613 alerts are on only when the server knows (IMP-255)', () => {
  const KEY = 'BEXbi4Y2jHkNVVit2ByRWSqb83eX2cYF0W45HyFFq1k';
  it('FR-613: a failed subscribe leaves alerts off', async () => {
    const { push, sub } = await pushBrowser(500);
    await expect(push.turnOn(KEY)).rejects.toMatchObject({ code: 'server_error' });
    expect(sub.unsubscribe).toHaveBeenCalledOnce();
    expect(await push.confirmedState()).toBe('off');
  });

  it('FR-613: a subscription the browser already had is not dropped by a failed call', async () => {
    const { push, sub } = await pushBrowser('offline', true);
    await expect(push.turnOn(KEY)).rejects.toMatchObject({ code: 'offline' });
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it('FR-613: the server is asked once per launch, and a refusal counts as off', async () => {
    const { push, fetch } = await pushBrowser(500, true);
    expect(await push.confirmedState()).toBe('off');
    expect(await push.confirmedState()).toBe('off');
    expect(fetch).toHaveBeenCalledTimes(1);
    const good = await pushBrowser(200, true);
    expect(await good.push.confirmedState()).toBe('on');
    expect(await good.push.confirmedState()).toBe('on');
    expect(good.fetch).toHaveBeenCalledTimes(1);
  });

  it('FR-613: no connection is not a refusal; it is tried again', async () => {
    const { push, fetch } = await pushBrowser('offline', true);
    expect(await push.confirmedState()).toBe('on');
    expect(await push.confirmedState()).toBe('on');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('FR-610: Alerts asks again each time it opens', async () => {
    const { push, fetch } = await pushBrowser(200, true);
    await push.confirmedState();
    await push.confirmedState({ again: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
