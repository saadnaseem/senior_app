// Audit and daily review of 2026-12-10 (improvements IMP-146 to IMP-160).
import { describe, expect, it } from 'vitest';
import { SUGAR_ITEM, isSugar } from '../../src/shared/measurements';
import { stopTodayText } from '../../src/shared/schedule';
import { zoneName } from '../../src/shared/tz';

describe('002 FR-143 Stop sheet: one message for today', () => {
  const none = { dropped: [], open: [], kept: [], done: false };

  it('FR-143: doses still to come and an open one are one message, in that order', () => {
    const text = stopTodayText(
      { ...none, dropped: ['21:00', '23:00'], open: ['08:00'] },
      'Insulin',
    );
    expect(text).toBe(
      "The 9:00 PM and 11:00 PM doses still to come today will not be on today's list. " +
        "The 8:00 AM dose has not been marked. It stays on today's list until someone marks it.",
    );
  });

  it('FR-143: a marked dose is named with what was done', () => {
    expect(
      stopTodayText({ ...none, kept: [{ hhmm: '23:30', status: 'given' }], done: true }, 'Insulin'),
    ).toBe("The 11:30 PM dose was already given and stays on today's list.");
    expect(
      stopTodayText({ ...none, kept: [{ hhmm: '08:00', status: 'skipped' }] }, 'Insulin'),
    ).toBe("The 8:00 AM dose was already skipped and stays on today's list.");
  });

  it('FR-143: nothing today says so', () => {
    expect(stopTodayText(none, 'Walk')).toBe('No Walk dose is left today.');
  });
});

describe('004 FR-341 Blood sugar with nothing scheduled', () => {
  it('FR-341: an item counts as blood sugar by its mg/dL unit, or by name with a unit', () => {
    expect(isSugar({ name: 'Sugar check', unit: 'mg/dL' })).toBe(true);
    expect(isSugar({ name: 'Glucose', unit: 'mmol/L' })).toBe(true);
    expect(isSugar({ name: 'Blood sugar', unit: ' MG/DL ' })).toBe(true);
    // A "Done"-only item cannot hold a number, so the Blood sugar button still shows.
    expect(isSugar({ name: 'Blood sugar', unit: null })).toBe(false);
    expect(isSugar({ name: 'Weight', unit: 'kg' })).toBe(false);
  });

  it('FR-341: the item Today adds is the Schedule shortcut (012 FR-1113)', () => {
    expect(SUGAR_ITEM).toEqual({ name: 'Blood sugar', unit: 'mg/dL', range: [20, 600] });
  });
});

describe('002 FR-145 zone named as people say it', () => {
  it('FR-145: a generic name, never the IANA id', () => {
    expect(zoneName('America/Los_Angeles')).toBe('Pacific Time');
    expect(zoneName('America/Los_Angeles')).not.toContain('/');
  });

  it('FR-145: a zone without a generic name falls back to its city', () => {
    expect(zoneName('UTC')).not.toMatch(/^GMT[+-]/);
    expect(zoneName('Not/A_Zone')).toBe('A Zone time');
  });
});
