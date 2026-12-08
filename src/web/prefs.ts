// Settings kept on this phone only (001 FR-050, FR-051) and the first-visit card (003 FR-252).
// Nothing here is sent to the server.

export type TextSize = 'normal' | 'larger' | 'largest';
export type Theme = 'auto' | 'light' | 'dark';

export const TEXT_SIZES: { value: TextSize; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'larger', label: 'Larger' },
  { value: 'largest', label: 'Largest' },
];
export const THEMES: { value: Theme; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** FR-050: the root font size, as a share of Normal. Every size and control is in rem. */
export const TEXT_SCALE: Record<TextSize, number> = { normal: 1, larger: 1.125, largest: 1.25 };

/** FR-252: the card shows on this many visits to Today, unless "Got it" comes first. */
export const INTRO_VISITS = 5;

export const KEYS = {
  textSize: 'care.textSize',
  theme: 'care.theme',
  intro: (memberId: string) => `care.intro.${memberId}`,
};

export const parseTextSize = (v: string | null): TextSize =>
  v === 'larger' || v === 'largest' ? v : 'normal';
export const parseTheme = (v: string | null): Theme => (v === 'light' || v === 'dark' ? v : 'auto');

/** FR-252: "dismissed", or how many times Today has been opened on this phone. */
export function introVisible(raw: string | null): boolean {
  if (raw === 'dismissed') return false;
  const n = Number(raw ?? 0);
  return !Number.isFinite(n) || n < INTRO_VISITS;
}
export function introAfterVisit(raw: string | null): string {
  if (raw === 'dismissed') return raw;
  const n = Number(raw ?? 0);
  return String((Number.isFinite(n) ? n : 0) + 1);
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** localStorage, or nothing when it is blocked (private mode): the defaults then apply. */
function store(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
export function readPref(key: string): string | null {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
export function writePref(key: string, value: string): void {
  try {
    store()?.setItem(key, value);
  } catch {
    // Not saved: the setting still applies until the page is reloaded.
  }
}

const PAPER = { light: '#EEF3F9', dark: '#0F1620' };

/** Apply both settings to the page; called before the first screen draws and on every change. */
export function applyPrefs(): void {
  const root = document.documentElement;
  const size = parseTextSize(readPref(KEYS.textSize));
  const theme = parseTheme(readPref(KEYS.theme));
  root.style.fontSize = size === 'normal' ? '' : `${TEXT_SCALE[size] * 100}%`;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  // The phone's status bar follows the chosen paper colour.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
    const dark = theme === 'dark' || (theme === 'auto' && m.media.includes('dark'));
    m.content = dark ? PAPER.dark : PAPER.light;
  });
}
