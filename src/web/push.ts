// This phone's alert subscription (007): service worker, permission, push subscription.
import { ApiFailure, api } from './api';
import { DISCARD, hasUnsavedForm, navigate } from './router';
import { typedText } from './update';

export type PushState =
  | 'unsupported' // browser has no Web Push
  | 'needs-home-screen' // iPhone/iPad Safari: push works only from the Home Screen app
  | 'blocked' // the person said no; only phone settings can undo it
  | 'off'
  | 'on';

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function registerWorker(): void {
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
    // 003 FR-295 (IMP-260): a tapped alert while the app is open.
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
      const m = e.data as { type?: string; url?: string } | null;
      if (m?.type === 'open' && typeof m.url === 'string') openFromAlert(m.url);
    });
  }
}

/** FR-295: go to an alert's screen, unless it is already open or the person keeps their typing. */
export function openFromAlert(url: string): void {
  const to = new URL(url, location.origin);
  if (to.origin !== location.origin || to.pathname === location.pathname) return;
  // A form's own guard asks in `navigate`; this is for text in a sheet or a search box.
  const typed = !hasUnsavedForm() && document.querySelector('dialog[open]') && typedText();
  if (typed && !window.confirm(DISCARD)) return;
  navigate(to.pathname + to.search);
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration('/')) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !('Notification' in window)
  ) {
    return isIos() && !standalone() ? 'needs-home-screen' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

function keyBytes(b64: string): Uint8Array<ArrayBuffer> {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** Ask for permission (must run from a tap) and register this phone. */
export async function turnOn(publicKey: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const had = await reg.pushManager.getSubscription();
  const sub =
    had ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(publicKey),
    }));
  const json = sub.toJSON();
  try {
    await api('POST', '/api/alerts/push/subscribe', { endpoint: json.endpoint, keys: json.keys });
  } catch (err) {
    // FR-613 (IMP-255): the server does not have it, so this phone must not say "on". One the
    // browser already had is left alone: the server may still be sending to it.
    if (!had) await sub.unsubscribe().catch(() => false);
    throw err;
  }
  onServer = true;
  return 'on';
}

/** This phone's push endpoint, if it has one (sent with sign-out, 007 FR-609). */
export async function currentEndpoint(): Promise<string | null> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub?.endpoint ?? null;
}

/** Whether the server took this phone's subscription this launch; null until it has answered. */
let onServer: boolean | null = null;

/** 001 FR-017: signed out from elsewhere, so the server dropped this phone; send it again next time. */
export const forgetOnServer = () => {
  onServer = null;
};

/**
 * 007 FR-610, FR-613 (IMP-255): this phone's state with the server's word on it. The subscription
 * the browser has is sent again (an upsert), once per launch or every time with `again`; if the
 * server refuses it, the phone is off. With no connection the browser's own state stands.
 */
export async function confirmedState({ again = false } = {}): Promise<PushState> {
  const state = await pushState();
  if (state !== 'on') return state;
  if (onServer === null || again) {
    const sub = await (await registration())?.pushManager.getSubscription();
    if (!sub) return 'off';
    try {
      const { endpoint, keys } = sub.toJSON();
      await sendQuietly('/api/alerts/push/subscribe', { endpoint, keys });
      onServer = true;
    } catch (err) {
      if (err instanceof ApiFailure) onServer = false;
    }
  }
  return onServer === false ? 'off' : 'on';
}

/**
 * A write that changes nothing on screen: not through `api`, which would mark every kept answer
 * out of date and make Today load twice at each launch. Throws ApiFailure on a refusal.
 */
async function sendQuietly(path: string, body: unknown): Promise<void> {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiFailure('server_error', 'Alerts could not be saved.', res.status, {});
}

export async function turnOff(): Promise<PushState> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api('POST', '/api/alerts/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  onServer = null;
  return 'off';
}
