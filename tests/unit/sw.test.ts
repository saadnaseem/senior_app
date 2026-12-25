import { afterEach, describe, expect, it, vi } from 'vitest';

// public/sw.js run with a stand-in browser: its listeners, one cache and its open windows.
type Handler = (event: Record<string, unknown>) => void;
const ORIGIN = 'https://care.test';
const page = (id: string) => `<head><meta name="build" content="${id}" /></head>`;

class FakeCache {
  kept = new Map<string, Response>();
  key = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
  match = async (r: Request | string) => this.kept.get(this.key(r))?.clone();
  put = async (r: Request | string, res: Response) => void this.kept.set(this.key(r), res);
  delete = async (r: Request | string) => this.kept.delete(this.key(r));
  keys = async () => [...this.kept.keys()].map((p) => new Request(ORIGIN + p));
}

async function worker(net: Record<string, () => Response>, clients: unknown[] = []) {
  vi.resetModules();
  const on: Record<string, Handler> = {};
  const cache = new FakeCache();
  const openWindow = vi.fn(async () => null);
  vi.stubGlobal('caches', { open: async () => cache, keys: async () => [] });
  vi.stubGlobal('fetch', async (r: Request | string) => {
    const path = new URL(typeof r === 'string' ? r : r.url, ORIGIN).pathname;
    const res = net[path]?.();
    if (!res) throw new TypeError('no network');
    Object.defineProperty(res, 'type', { value: 'basic' });
    return res;
  });
  vi.stubGlobal('self', {
    location: { origin: ORIGIN },
    addEventListener: (name: string, fn: Handler) => (on[name] = fn),
    skipWaiting: () => {},
    clients: { matchAll: async () => clients, openWindow, claim: async () => {} },
  });
  // @ts-expect-error a plain script with no exports
  await import('../../public/sw.js');

  const run = async (name: string, event: Record<string, unknown>) => {
    const later: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    on[name]!({
      ...event,
      waitUntil: (p: Promise<unknown>) => later.push(p),
      respondWith: (p: Promise<Response>) => (answer = p),
    });
    const res = await answer;
    await Promise.all(later);
    return res;
  };
  const get = (path: string, mode = 'cors') =>
    run('fetch', { request: { url: ORIGIN + path, method: 'GET', mode } });
  const tap = (url: string) =>
    run('notificationclick', { action: '', notification: { data: { url }, close: () => {} } });
  return { cache, get, tap, openWindow };
}

const html = (body: string) => new Response(body, { headers: { 'Content-Type': 'text/html' } });
const js = () => new Response('x', { headers: { 'Content-Type': 'text/javascript' } });

afterEach(() => vi.unstubAllGlobals());

describe('CK-217 the kept files', () => {
  it('NFR-217: a new page drops only files its build does not have', async () => {
    const build = { id: 'b2', assets: ['/assets/index-2.js', '/assets/Trends-2.js'] };
    const w = await worker({
      '/': () => html(page('b2')),
      '/build.json': () => Response.json(build),
    });
    for (const f of ['index-1.js', 'index-2.js', 'Trends-2.js'])
      await w.cache.put(`/assets/${f}`, js());
    await w.get('/', 'navigate');
    // The Trends file is not named in the page, and stays.
    expect([...w.cache.kept.keys()].sort()).toEqual([
      '/assets/Trends-2.js',
      '/assets/index-2.js',
      '/index.html',
    ]);
  });

  it('NFR-217: with no list, or another build’s, nothing is dropped', async () => {
    for (const build of [undefined, () => Response.json({ id: 'b3', assets: [] })]) {
      const w = await worker({
        '/': () => html(page('b2')),
        ...(build ? { '/build.json': build } : {}),
      });
      await w.cache.put('/assets/index-1.js', js());
      await w.get('/', 'navigate');
      expect(w.cache.kept.has('/assets/index-1.js')).toBe(true);
    }
  });

  it('NFR-217: a page answered in place of a built file is not kept as that file', async () => {
    const w = await worker({ '/assets/Old-1.js': () => html('<html>'), '/assets/New-1.js': js });
    await w.get('/assets/Old-1.js');
    await w.get('/assets/New-1.js');
    expect([...w.cache.kept.keys()]).toEqual(['/assets/New-1.js']);
  });
});

describe('CK-1854 the way to Google and back', () => {
  it('FR-1854: the kept page never answers /auth/google, even with no network', async () => {
    const w = await worker({});
    await w.cache.put('/index.html', html(page('b1')));
    expect(await w.get('/', 'navigate')).toBeDefined(); // the kept page does answer the app itself
    expect(await w.get('/auth/google/callback?code=x', 'navigate')).toBeUndefined();
  });
});

describe('CK-295 a tapped alert', () => {
  it('FR-295: the open app comes to the front and is told where to go', async () => {
    const open = { url: `${ORIGIN}/history`, focus: vi.fn(), postMessage: vi.fn() };
    const w = await worker({}, [open]);
    await w.tap('/');
    expect(open.postMessage).toHaveBeenCalledWith({ type: 'open', url: '/' });
    expect(open.focus).toHaveBeenCalledOnce();
    expect(w.openWindow).not.toHaveBeenCalled();
  });

  it('FR-295: with no window open, the alert’s screen opens', async () => {
    const w = await worker({});
    await w.tap('/');
    expect(w.openWindow).toHaveBeenCalledWith('/');
  });
});

describe('IMP-333 only the app page is kept', () => {
  it('NFR-206: another HTML answer never replaces the kept page', async () => {
    const w = await worker({
      '/': () => html(page('b1')),
      '/build.json': () => Response.json({ id: 'b1', assets: [] }),
      '/other': () => html('<h1>Let Assistant log for Dad?</h1>'),
    });
    await w.get('/', 'navigate');
    const res = await w.get('/other', 'navigate');
    expect(await res!.text()).toContain('Let Assistant');
    expect(await (await w.cache.match('/index.html'))!.text()).toContain('content="b1"');
  });

  it('FR-1403: the assistants’ addresses are left to the network', async () => {
    const w = await worker({});
    for (const path of [
      '/oauth/authorize',
      '/mcp',
      '/mcp/x',
      '/.well-known/oauth-protected-resource',
    ])
      expect(await w.get(path, 'navigate'), path).toBeUndefined();
  });
});
