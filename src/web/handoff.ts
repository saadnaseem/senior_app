/**
 * 004 FR-346: a reading type just added from Today's "Add new" page, so Today opens its entry
 * sheet when it comes back. Kept in memory only; a reload simply shows Today. It is cleared only
 * once the sheet opens, so a Today that mounts twice still gets it.
 */
let next: { itemId: string; until: number } | null = null;

export function openReadingNext(itemId: string): void {
  next = { itemId, until: Date.now() + 30_000 };
}

/** The item to open, if it was added in the last 30 seconds. */
export function readingNext(): string | null {
  if (next && Date.now() > next.until) next = null;
  return next?.itemId ?? null;
}

export function clearReadingNext(): void {
  next = null;
}
