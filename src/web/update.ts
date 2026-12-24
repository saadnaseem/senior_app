// 003 NFR-215 (IMP-257): an app left open moves to the new version by itself, when nothing is at
// stake. The page and /build.json carry the build's id (vite.config.ts); the dev server has none.
import { isWriting } from './api';
import { hasUnsavedForm } from './router';

/** At most one reload per build in this long, so a mismatch that stays can never loop. */
export const RETRY_MS = 6 * 3_600_000;
const TRIED_KEY = 'cc_update_tried';

export interface AtStake {
  sheetOpen: boolean;
  /** An unsaved form, or text typed anywhere on the screen. */
  dirty: boolean;
  /** A save on its way: a reload could lose it. */
  writing: boolean;
}

/** `tried` is the last reload this tab made for an update. */
export function shouldReload(
  build: string | null,
  server: string | null,
  now: AtStake,
  tried: { build: string; at: number } | null,
  at: number,
): boolean {
  if (!build || !server || build === server) return false;
  if (now.sheetOpen || now.dirty || now.writing) return false;
  return !(tried && tried.build === server && at - tried.at < RETRY_MS);
}

export const pageBuild = (): string | null =>
  document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content || null;

/** The build the server has now, or null when it cannot be told (offline, no build file). */
export async function serverBuild(): Promise<string | null> {
  try {
    const res = await fetch('/build.json', { cache: 'no-store' });
    const id = ((await res.json()) as { id?: unknown }).id;
    return res.ok && typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

/** Whether this page is older than the server's build. */
export async function updateWaiting(): Promise<boolean> {
  const mine = pageBuild();
  const server = mine && (await serverBuild());
  return Boolean(server && server !== mine);
}

/** Any typed text on the screen (choices such as radio buttons are saved or guarded elsewhere). */
export function typedText(): boolean {
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input:not([type=radio]):not([type=checkbox]):not([type=hidden]), select, textarea',
  );
  return [...fields].some((f) => f.value !== '');
}

const atStake = (): AtStake => ({
  sheetOpen: document.querySelector('dialog[open]') !== null,
  dirty: hasUnsavedForm() || typedText(),
  writing: isWriting(),
});

/**
 * Watch for a new build while signed in. It reloads as the app comes back to the front: at once
 * when the new build is already known, or when the answer lands before the person touches anything.
 */
export function watchForUpdate(reload: () => void = () => window.location.reload()): () => void {
  const mine = pageBuild();
  if (!mine) return () => {};
  let server: string | null = null;
  let touched = false;
  const touch = () => (touched = true);

  const go = () => {
    try {
      const tried = JSON.parse(sessionStorage.getItem(TRIED_KEY) ?? 'null') as {
        build: string;
        at: number;
      } | null;
      if (!shouldReload(mine, server, atStake(), tried, Date.now())) return;
      sessionStorage.setItem(TRIED_KEY, JSON.stringify({ build: server, at: Date.now() }));
    } catch {
      return; // nowhere to remember the try, so it could loop: leave it to the next launch
    }
    reload();
  };
  const onVisible = async () => {
    if (document.visibilityState !== 'visible') return;
    touched = false;
    go();
    server = (await serverBuild()) ?? server;
    if (!touched && document.visibilityState === 'visible') go();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pointerdown', touch, true);
  window.addEventListener('keydown', touch, true);
  void serverBuild().then((b) => (server = b ?? server));
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('pointerdown', touch, true);
    window.removeEventListener('keydown', touch, true);
  };
}
