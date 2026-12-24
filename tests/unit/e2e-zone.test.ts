// Tech-stack §8 (IMP-294): the browser suite never has to skip a test for being near midnight.
import { describe, expect, it } from 'vitest';
import { utcToLocal } from '../../src/shared/tz';
import { pickZone } from '../e2e/zone';

describe('IMP-294 the e2e zone', () => {
  it('IMP-294: whenever the suite starts, Dad’s time is 9 AM to 1:59 PM', () => {
    // Every half hour of a week in winter and one in summer.
    for (const start of ['2026-12-21T00:00:00Z', '2027-06-21T00:00:00Z'])
      for (let i = 0; i < 7 * 48; i++) {
        const t = Date.parse(start) + i * 30 * 60_000;
        const { hhmm } = utcToLocal(t, pickZone(t));
        expect(hhmm >= '09:00' && hhmm < '14:00', `${new Date(t).toISOString()} ${hhmm}`).toBe(
          true,
        );
      }
  });
});
