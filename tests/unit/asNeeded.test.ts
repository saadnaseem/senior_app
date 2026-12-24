// 013 FR-1305 (IMP-288): the words of the as-needed check.
import { describe, expect, it } from 'vitest';
import { asNeededCheck, checkText } from '../../src/shared/asNeeded';

const Z = 'Asia/Karachi';
const at = (hhmm: string) => Date.parse(`2026-12-06T${hhmm}:00+05:00`);
const given = (...hhmm: string[]) =>
  hhmm.map((h) => ({ takenAt: new Date(at(h)).toISOString(), by: 'Ayesha' }));
const ask = (
  limits: { gapHours: number | null; maxPerDay: number | null },
  doses: string[],
  when: string,
  now = when,
) => {
  const c = asNeededCheck(limits, given(...doses), at(when), () => true);
  return c && { kind: c.kind, text: checkText(c, at(now), Z) };
};

describe('013 FR-1305 as-needed check', () => {
  it('FR-1305: at the daily limit the check says the limit, not a next time', () => {
    expect(ask({ gapHours: 4, maxPerDay: 3 }, ['06:00', '10:00', '14:00'], '15:00')).toEqual({
      kind: 'max',
      text: 'Ayesha gave it at 2:00 PM. It has been given 3 times today; the limit is 3 a day.',
    });
    // One below the limit, the gap still speaks.
    expect(ask({ gapHours: 4, maxPerDay: 4 }, ['06:00', '10:00', '14:00'], '15:00')!.text).toBe(
      'Ayesha gave it at 2:00 PM. At least 4 hours apart: next from 6:00 PM.',
    );
  });

  it('FR-1305: a picked earlier time names the dose it is too close to, with no next time', () => {
    const text =
      'Ayesha gave it at 10:00 AM. That is too close to the 10:00 AM dose: at least 4 hours apart.';
    expect(ask({ gapHours: 4, maxPerDay: null }, ['10:00'], '09:00', '11:00')!.text).toBe(text);
    expect(ask({ gapHours: 4, maxPerDay: null }, ['10:00'], '12:00', '15:00')!.text).toBe(text);
    // Two doses near it: the nearest one.
    expect(ask({ gapHours: 4, maxPerDay: null }, ['10:00', '14:00'], '11:00', '15:00')!.text).toBe(
      text,
    );
  });

  it('FR-1313: another day is named by its date, never "yesterday" or "today"', () => {
    const dec9 = Date.parse('2026-12-09T09:00:00+05:00');
    const limits = { gapHours: 4, maxPerDay: null };
    const day = { gapHours: null, maxPerDay: 1 };
    const said = (l: Parameters<typeof asNeededCheck>[0], now: number) =>
      checkText(
        asNeededCheck(l, given('14:10'), at('15:00'), () => true)!,
        now,
        Z,
      );
    expect(said(limits, dec9)).toBe(
      'Ayesha gave it on Sun, Dec 6 at 2:10 PM. That is too close to the Sun, Dec 6, 2:10 PM dose: at least 4 hours apart.',
    );
    expect(said(day, dec9)).toBe(
      'Ayesha gave it on Sun, Dec 6 at 2:10 PM. It has been given once on Sun, Dec 6; the limit is 1 a day.',
    );
    const dec7 = Date.parse('2026-12-07T09:00:00+05:00');
    expect(said(day, dec7)).toBe(
      'Ayesha gave it yesterday at 2:10 PM. It has been given once yesterday; the limit is 1 a day.',
    );
  });
});
