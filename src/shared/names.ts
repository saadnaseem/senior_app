export const MEMBER_NAME_MAX = 30;
export const RECIPIENT_NAME_MAX = 40;

export type NameResult =
  { ok: true; name: string } | { ok: false; reason: 'empty' | 'too_long' | 'no_letters' };

export function normaliseName(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

/** Comparison key: case-insensitive, surrounding spaces ignored (FR-008). */
export function nameKey(raw: string): string {
  return normaliseName(raw).toLocaleLowerCase('en');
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
