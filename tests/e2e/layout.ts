import type { Page } from '@playwright/test';

/**
 * 003 NFR-220 (IMP-265): what is wrong with a page at this width: a word drawn on more than one
 * line although it would fit on one, a chip or tab word that wraps, text pushed out of the
 * screen, or a page that scrolls sideways.
 */
export async function layoutFaults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const faults: string[] = [];
    const root = document.documentElement;
    const over = root.scrollWidth - root.clientWidth;
    if (over > 0) faults.push(`page scrolls ${over}px sideways`);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement!;
      if (el.closest('.sr-only, [aria-hidden="true"], svg, script, style, thead')) continue;
      const text = n.textContent ?? '';
      // The room the word had: the nearest box that is not inline.
      let box = el;
      while (getComputedStyle(box).display === 'inline') box = box.parentElement!;
      const cs = getComputedStyle(box);
      const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      for (const m of text.matchAll(/\S+/g)) {
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        if (!rects.length) continue;
        const lines = new Set(rects.map((r) => Math.round(r.top))).size;
        // A word longer than a whole row has to break somewhere (001 IMP-011); a hyphen or
        // a slash is a fair place to break.
        const width = rects.reduce((w, r) => w + r.width, 0);
        const row = Math.min(root.clientWidth, 480) - 62; // a row's or the page's inner width
        if (lines > 1 && width < row && !/[-/·]/.test(m[0]))
          faults.push(
            `"${m[0]}" is split over ${lines} lines (${Math.round(width)}px in ${room}px)`,
          );
        const right = Math.max(...rects.map((r) => r.right));
        if (right > root.clientWidth + 1)
          faults.push(`"${m[0]}" runs off the screen (${Math.round(right)}px)`);
      }
    }
    for (const c of document.querySelectorAll<HTMLElement>(
      '.chip, nav[aria-label="Main"] a span',
    )) {
      range.selectNodeContents(c);
      const tops = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 12);
      const high = Math.max(...tops.map((r) => r.bottom)) - Math.min(...tops.map((r) => r.top));
      if (high > parseFloat(getComputedStyle(c).fontSize) * 2)
        faults.push(`"${c.textContent}" is on more than one line`);
    }
    // A button's words stay inside its edge.
    for (const b of document.querySelectorAll<HTMLElement>('button, input')) {
      if (b.scrollWidth > b.clientWidth + 1 && !b.matches('.truncate, .sr-only'))
        faults.push(
          `"${b.textContent || b.id}" is wider than its box by ${b.scrollWidth - b.clientWidth}px`,
        );
    }
    return [...new Set(faults)];
  });
}
