export const MEMBER_NAME_MAX = 30;
export const RECIPIENT_NAME_MAX = 40;

export type NameResult =
  { ok: true; name: string } | { ok: false; reason: 'empty' | 'too_long' | 'no_letters' };

/**
 * 001 FR-067 (IMP-139): control characters (NUL and the like) become spaces, and the characters
 * that flip or isolate text direction (U+202A to U+202E, U+2066 to U+2069) are dropped, so a
 * name or note cannot hide text or show it reversed. Joiners inside emoji are kept.
 * IMP-194: invisible and blank-looking characters are dropped too (see below).
 */
export function cleanText(raw: string): string {
  return (
    raw
      .normalize('NFC')
      .replace(/\p{Cc}/gu, ' ')
      .replace(/[\u202A-\u202E\u2066-\u2069]/gu, '')
      // IMP-194: invisible characters that would make a second "Ali" or a blank-looking name:
      // zero-width space, word joiner, BOM, soft hyphen, direction marks, Mongolian vowel
      // separator and the Hangul fillers. The joiners (U+200C, U+200D) stay inside text, where
      // Urdu, Persian and emoji need them, but not at either end.
      .replace(/[\u200B\u200E\u200F\u2060-\u2064\uFEFF\u00AD\u180E\u115F\u1160\u3164\uFFA0]/gu, '')
      // IMP-344: the Arabic letter mark, combining grapheme joiner, Khmer invisible vowels, tags.
      .replace(/[\u061C\u034F\u17B4\u17B5\u{E0000}-\u{E007F}]/gu, '')
      .trim()
      .replace(/^[\u200C\u200D\s]+|[\u200C\u200D\s]+$/gu, '')
      .replace(/\s+/gu, ' ')
  );
}

export function normaliseName(raw: string): string {
  return cleanText(raw);
}

/** Comparison key: case-insensitive, surrounding spaces ignored (FR-008). */
export function nameKey(raw: string): string {
  // IMP-344: a variation selector changes how a character is drawn, not which name it is.
  return normaliseName(raw)
    .replace(/[\uFE00-\uFE0F]/gu, '')
    .toLocaleLowerCase('en');
}

export function validateName(raw: string, max = MEMBER_NAME_MAX): NameResult {
  const name = normaliseName(raw);
  if (name.length === 0) return { ok: false, reason: 'empty' };
  if ([...name].length > max) return { ok: false, reason: 'too_long' };
  if (!/[\p{L}\p{N}]/u.test(name)) return { ok: false, reason: 'no_letters' };
  return { ok: true, name };
}

export function nameProblem(reason: 'empty' | 'too_long' | 'no_letters', max = MEMBER_NAME_MAX) {
  switch (reason) {
    case 'empty':
      return 'Please type a name.';
    case 'too_long':
      return `Names can be up to ${max} characters.`;
    case 'no_letters':
      return 'A name needs at least one letter or number.';
  }
}

/** 002 FR-148 (IMP-273): the counter line once a name cannot get longer. */
export const nameFull = (max: number) => `${max} of ${max}. That is the longest a name can be.`;

/**
 * 002 FR-151 (improvements IMP-032): the other item already called this name (case and outer
 * spaces ignored), for a warning that does not stop the save. Null when there is none.
 */
export function duplicateName(
  name: string,
  items: { id: string; name: string }[],
  selfId?: string,
): string | null {
  const key = nameKey(name);
  if (!key) return null;
  return items.find((i) => i.id !== selfId && nameKey(i.name) === key)?.name ?? null;
}
