// seniorApp service worker: shows alerts (007) and handles Snooze / End from the notification.
//
// 003 NFR-206 (D-023, IMP-073): it keeps the app's own files on the phone, so the app opens on a
// weak signal. It NEVER keeps Dad's data: nothing under /api/ is stored, and every screen still
// asks the server, so a stale chart is never shown as current.
//   - The page itself: from the network first; the copy here only if the network fails or takes
//     longer than SHELL_WAIT_MS.
//   - /assets/*: built files with a content hash in their name, so a kept copy is always right.
//     When a new page arrives, built files that are not in its build (/build.json) are dropped.

const CACHE = 'app-files-v1';
const SHELL = '/index.html';
const SHELL_WAIT_MS = 3000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);

/**
 * NFR-217 (IMP-260): drop built files the new page's build does not have. The list comes from
 * /build.json; if it cannot be read, or is another build's, nothing is dropped this time.
 */
async function prune(cache, html) {
  const id = (html.match(/<meta name="build" content="([^"]+)"/) || [])[1];
  if (!id) return;
  const build = await fetch('/build.json', { cache: 'no-store' })
    .then((r) => r.json())
    .catch(() => null);
  if (!build || build.id !== id || !Array.isArray(build.assets)) return;
  const keep = new Set(build.assets);
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/assets/') && !keep.has(path)) await cache.delete(req);
  }
}

async function page(request, later) {
  const cache = await caches.open(CACHE);
  const fromNetwork = fetch(request).then(async (res) => {
    const type = res.headers.get('Content-Type') || '';
    if (res.ok && res.type === 'basic' && type.includes('text/html')) {
      const html = await res.clone().text();
      // Only the app's own page is kept (IMP-333): any other HTML answer is passed on as it is.
      if (!html.includes('name="build"')) return res;
      // 001 FR-062: the kept page keeps the security headers (CSP, HSTS and the rest) it came with.
      const headers = new Headers(res.headers);
      headers.delete('Content-Length'); // the kept body is the decoded text
      headers.delete('Content-Encoding');
      await cache.put(SHELL, new Response(html, { headers }));
      later(prune(cache, html).catch(() => {})); // never holds up the page
    }
    return res;
  });
  const kept = await cache.match(SHELL);
  if (!kept) return fromNetwork;
  // A weak signal: after SHELL_WAIT_MS, open the kept page; the network copy still refreshes it.
  const late = new Promise((resolve) => setTimeout(() => resolve(kept), SHELL_WAIT_MS));
  return Promise.race([fromNetwork.catch(() => kept), late]);
}

async function asset(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  if (kept) return kept;
  const res = await fetch(request);
  // A file that is gone after a deploy answers with the page itself (HTML): never kept as the file.
  const html = (res.headers.get('Content-Type') || '').includes('text/html');
  if (res.ok && res.type === 'basic' && !html) await cache.put(request, res.clone());
  return res;
}

/** Ask for time to finish `p`; refused once the event is over (the kept page was used). */
function keepAlive(event, p) {
  try {
    event.waitUntil(p);
  } catch {
    // It runs on for as long as the browser lets it.
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // Dad's data: always the network, never kept
  // 018: the way to Google and back. The kept page must never answer it, however slow it is.
  if (url.pathname.startsWith('/auth/')) return;
  // 014: the assistants' pages (the Allow page among them) are not the app (IMP-333).
  if (/^\/(oauth\/|mcp(\/|$)|\.well-known\/)/.test(url.pathname)) return;
  if (req.mode === 'navigate') event.respondWith(page(req, (p) => keepAlive(event, p)));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(asset(req));
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'seniorApp', body: event.data ? event.data.text() : '' };
  }
  // 005 FR-412: a combined alert carries every dose in it; Snooze and End act on all of them.
  const doses =
    Array.isArray(data.doses) && data.doses.length ? data.doses : data.dose ? [data.dose] : [];
  const actions = doses.length
    ? [
        { action: 'snooze', title: 'Snooze 10 min' },
        { action: 'end', title: 'End alarm' },
      ]
    : [];
  event.waitUntil(
    self.registration.showNotification(data.title || 'seniorApp', {
      body: data.body || '',
      tag: data.tag || 'care-chart',
      renotify: true,
      requireInteraction: Boolean(data.urgent),
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      data: { url: data.url || '/', doses },
      actions,
    }),
  );
});

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.ok;
}

async function openApp(url) {
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of all) {
    if (new URL(c.url).origin === self.location.origin) {
      // 003 FR-295 (IMP-260): the page moves itself, without a reload, so nothing typed or being
      // saved is lost.
      c.postMessage({ type: 'open', url });
      await c.focus();
      return;
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener('notificationclick', (event) => {
  const { url, doses, dose } = event.notification.data || {};
  const list = Array.isArray(doses) ? doses : dose ? [dose] : [];
  event.notification.close();
  event.waitUntil(
    (async () => {
      if (list.length && (event.action === 'snooze' || event.action === 'end')) {
        const results = await Promise.all(
          list.map((d) => post(`/api/alerts/${event.action}`, d).catch(() => false)),
        );
        if (results.every(Boolean)) return;
        // Signed out or offline: open the app so the person can act there.
      }
      await openApp(url || '/');
    })(),
  );
});

// 007 FR-611: the browser replaced this phone's subscription; register the new one, drop the old.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription || null;
      let sub = event.newSubscription || null;
      if (!sub && old) {
        sub = await self.registration.pushManager.subscribe(old.options).catch(() => null);
      }
      if (sub) {
        const json = sub.toJSON();
        await post('/api/alerts/push/subscribe', {
          endpoint: json.endpoint,
          keys: json.keys,
        }).catch(() => false);
      }
      if (old && (!sub || sub.endpoint !== old.endpoint)) {
        await post('/api/alerts/push/unsubscribe', { endpoint: old.endpoint }).catch(() => false);
      }
    })(),
  );
});
