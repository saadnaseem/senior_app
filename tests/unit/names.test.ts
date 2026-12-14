import { describe, expect, it } from 'vitest';
import { cleanText, duplicateName, nameKey, validateName } from '../../src/shared/names';

describe('FR-008: member name rules', () => {
  it('FR-008: trims and collapses inner spaces', () => {
    expect(validateName('  Ayesha   Khan ')).toEqual({ ok: true, name: 'Ayesha Khan' });
  });

  it('FR-008: name key ignores case and surrounding spaces', () => {
    expect(nameKey(' MOM ')).toBe(nameKey('mom'));
  });

  it('FR-008: accepts exactly 30 characters, refuses 31', () => {
    expect(validateName('a'.repeat(30)).ok).toBe(true);
    expect(validateName('a'.repeat(31))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('FR-008: counts characters, not UTF-16 units', () => {
    expect(validateName('Ünal Çelik').ok).toBe(true);
    expect(validateName('ب'.repeat(30)).ok).toBe(true);
  });

  it('FR-008: refuses blank and spaces-only names', () => {
    expect(validateName('')).toEqual({ ok: false, reason: 'empty' });
    expect(validateName('    ')).toEqual({ ok: false, reason: 'empty' });
  });

  it('FR-008: refuses names with no letter or digit', () => {
    expect(validateName('🙂🙂')).toEqual({ ok: false, reason: 'no_letters' });
    expect(validateName('---')).toEqual({ ok: false, reason: 'no_letters' });
  });

  it('FR-002: recipient name allows up to 40 characters', () => {
    expect(validateName('a'.repeat(40), 40).ok).toBe(true);
    expect(validateName('a'.repeat(41), 40).ok).toBe(false);
  });
});

describe('CK-180 FR-151: duplicate item names warn', () => {
  const items = [
    { id: 'a', name: 'Insulin' },
    { id: 'b', name: 'Morning pills' },
  ];
  it('FR-151: finds another item with the same name, ignoring case and outer spaces', () => {
    expect(duplicateName('  insulin ', items)).toBe('Insulin');
    expect(duplicateName('MORNING PILLS', items)).toBe('Morning pills');
  });
  it('FR-151: not the item being edited, not a different or empty name', () => {
    expect(duplicateName('Insulin', items, 'a')).toBeNull();
    expect(duplicateName('Night pills', items)).toBeNull();
    expect(duplicateName('   ', items)).toBeNull();
  });
});

describe('IMP-194 (001 FR-067) invisible characters', () => {
  it('a zero-width space, BOM or direction mark does not make a second name', () => {
    for (const odd of ['Ali\u200B', '\uFEFFAli', 'A\u200Eli', 'Ali\u200D', '\u2060Ali\u00AD']) {
      expect(nameKey(odd)).toBe(nameKey('Ali'));
    }
  });
  it('a Hangul filler alone is not a name', () => {
    expect(validateName('\u3164').ok).toBe(false);
    expect(validateName('\u3164\u3164 ').ok).toBe(false);
  });
  it('joiners inside Urdu and emoji are kept', () => {
    expect(cleanText('می\u200Cخواهم')).toBe('می\u200Cخواهم');
    expect(cleanText('👨\u200D👩\u200D👧')).toBe('👨\u200D👩\u200D👧');
  });
});
