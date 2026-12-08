// seniorApp service worker: shows alerts (007) and handles Snooze / End from the notification.
// It caches nothing: the app is live data, and a stale chart is worse than no chart.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'seniorApp', body: event.data ? event.data.text() : '' };
  }
  const actions = data.dose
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
      data: { url: data.url || '/', dose: data.dose || null },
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
      await c.focus();
      return;
    }
  }
  await self.clients.openWindow(url);
}

self.addEventListener('notificationclick', (event) => {
  const { url, dose } = event.notification.data || {};
  event.notification.close();
  event.waitUntil(
    (async () => {
      if (dose && (event.action === 'snooze' || event.action === 'end')) {
        const ok = await post(`/api/alerts/${event.action}`, dose).catch(() => false);
        if (ok) return;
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
