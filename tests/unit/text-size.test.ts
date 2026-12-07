import { describe, expect, it } from 'vitest';

// NFR-004: the screens use only the design system's sizes (all ≥ 18px), never Tailwind's
// default small sizes or hand-written pixel sizes.
const sources = import.meta.glob('../../src/web/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('NFR-004: no text below 18px in the screens', () => {
  it('finds the screen sources', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(5);
  });

  it.each(Object.entries(sources))('%s uses only design-system text sizes', (_file, src) => {
    expect(src).not.toMatch(/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/);
    expect(src).not.toMatch(/\btext-\[\d/);
    expect(src).not.toMatch(/fontSize/);
  });
});
