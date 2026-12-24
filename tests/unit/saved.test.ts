import { describe, expect, it } from 'vitest';
import { savedOn } from '../../src/web/components/dose/saved';

// 004 FR-343 (IMP-274): the saved message names the value.
describe('CK-343 what a saved reading says', () => {
  const [today, before] = ['2026-12-23', '2026-12-09'];
  it('FR-343: Today names the value, on today and on another day', () => {
    expect(savedOn('today', today, today, '130/85')).toBe(
      'Saved 130/85. It is in the readings further down.',
    );
    expect(savedOn('today', today, before, 'Blood sugar 123 mg/dL')).toBe(
      'Saved Blood sugar 123 mg/dL on Wednesday, December 9. It is in History.',
    );
  });
  it('FR-343: a day page names the value, on that day and on another', () => {
    expect(savedOn('day', before, before, '300 mL')).toBe('Saved 300 mL.');
    expect(savedOn('day', before, today, '300 mL')).toBe(
      "Saved 300 mL on Wednesday, December 23. It is on that day's page.",
    );
  });
  it('FR-343: without the value the words stay as they were', () => {
    expect(savedOn('today', today, today)).toBe('Saved. It is in the readings further down.');
    expect(savedOn('today', today)).toBe('Saved. It is in the readings further down.');
    expect(savedOn('today', today, before)).toBe(
      'Saved on Wednesday, December 9. It is in History.',
    );
    expect(savedOn('day', before, before)).toBeNull();
    expect(savedOn('day', before, today)).toBe(
      "Saved on Wednesday, December 23. It is on that day's page.",
    );
  });
});
