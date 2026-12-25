import { describe, expect, it } from 'vitest';
import { band, type Dose } from '../../src/shared/today';

const dose = (state: Dose['state'], name: string, hhmm: string): Dose => ({
  itemId: name,
  kind: 'medicine',
  name,
  doseText: null,
  usualBy: null,
  hhmm,
  at: '',
  state,
  record: null,
});

describe('CK-269 audit 2026-12-10: the band after midnight (IMP-126)', () => {
  it("FR-269: at 00:05 last night's open dose and today's are named with their days and counted apart", () => {
    const night = dose('overdue', 'Night pill', '22:30');
    const midnight = dose('overdue', 'Midnight pill', '23:30');
    const today = dose('due', 'Insulin', '00:00');
    expect(band([today], [night])).toEqual({
      tone: 'overdue',
      headline: 'Night pill 10:30 PM last night is overdue',
      detail: 'Also due now: Insulin 12:00 AM',
      shown: false,
    });
    expect(band([today], [night, midnight]).headline).toBe(
      '2 doses overdue from last night: Night pill 10:30 PM last night and Midnight pill 11:30 PM last night',
    );
    const todayLate = dose('overdue', 'Insulin', '00:00');
    expect(band([todayLate], [night])).toEqual({
      tone: 'overdue',
      headline: 'Insulin 12:00 AM is overdue',
      detail: 'Give each one and tap Given, or tap Skip with a reason.',
      lastNight: 'From last night: Night pill 10:30 PM last night is overdue',
      shown: false,
    });
    expect(
      band([dose('later', 'Insulin', '08:00')], [dose('due', 'Night pill', '23:50')]),
    ).toMatchObject({
      tone: 'due',
      headline: 'Due now: Night pill 11:50 PM last night',
    });
  });
});

describe('CK-207 audit 2026-12-10: a skipped day never reads as done (IMP-127)', () => {
  it('FR-207: no "Done" or "All" when nothing was given', () => {
    const skips = Array.from({ length: 13 }, (_, i) => dose('skipped', `Pill ${i}`, '08:00'));
    expect(band(skips).headline).toBe('No doses given today · 13 skipped');
    expect(band([...skips, dose('later', 'Insulin', '20:00')]).headline).toBe(
      'No doses given yet · 13 skipped',
    );
    for (const b of [band(skips), band([dose('skipped', 'A', '08:00')])]) {
      expect(b.headline).not.toMatch(/Done|All/);
      expect(b.tone).toBe('neutral');
    }
  });

  it('FR-207: mixed and all-given wordings', () => {
    const given = Array.from({ length: 8 }, (_, i) => dose('given', `G${i}`, '08:00'));
    const skipped = [dose('skipped', 'S1', '09:00'), dose('skipped', 'S2', '09:00')];
    expect(band([...given, ...skipped]).headline).toBe('8 of 10 given · 2 skipped');
    expect(band([...given, ...skipped, dose('later', 'L', '20:00')]).headline).toBe(
      'So far 8 of 10 given · 2 skipped',
    );
    expect(band(given)).toMatchObject({ tone: 'done', headline: 'All given today' });
  });
});
