import { describe, expect, it } from 'vitest';
import {
  INTRO_VISITS,
  TEXT_SCALE,
  introAfterVisit,
  introVisible,
  parseTextSize,
  parseTheme,
} from '../../src/web/prefs';

describe('CK-180 settings on this phone', () => {
  it('FR-050: text size defaults to Normal; Larger and Largest scale the root', () => {
    expect(parseTextSize(null)).toBe('normal');
    expect(parseTextSize('huge')).toBe('normal');
    expect(parseTextSize('larger')).toBe('larger');
    expect(parseTextSize('largest')).toBe('largest');
    expect(TEXT_SCALE).toEqual({ normal: 1, larger: 1.125, largest: 1.25 });
  });

  it('FR-051: light or dark defaults to Automatic', () => {
    expect(parseTheme(null)).toBe('auto');
    expect(parseTheme('purple')).toBe('auto');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });

  it('FR-252: the card shows on the first 5 visits, and never after Got it', () => {
    let raw: string | null = null;
    const shown: boolean[] = [];
    for (let i = 0; i < INTRO_VISITS + 2; i++) {
      shown.push(introVisible(raw));
      raw = introAfterVisit(raw);
    }
    expect(shown).toEqual([true, true, true, true, true, false, false]);
    expect(introVisible('dismissed')).toBe(false);
    expect(introAfterVisit('dismissed')).toBe('dismissed');
    expect(introVisible('garbage')).toBe(true);
  });
});
