import { describe, expect, it } from 'vitest';
import { ApiFailure, failedMessage } from '../../src/web/api';

describe('IMP-061 a refused dose says it was not saved', () => {
  const dose = { name: 'Insulin', hhmm: '20:00' };
  it('FR-206: names who already recorded it and that this tap did not count', () => {
    const err = new ApiFailure('dose_taken', 'Ayesha already recorded this at 7:58 PM.', 409, {
      by: 'Ayesha',
    });
    expect(failedMessage(dose, err)).toBe(
      'Not saved: Ayesha already recorded this at 7:58 PM. Check with them before giving Insulin 8:00 PM again.',
    );
  });
  it('FR-206: other failures name the dose', () => {
    const err = new ApiFailure('offline', 'No connection — try again.', 0, {});
    expect(failedMessage(dose, err)).toBe('Insulin 8:00 PM: No connection — try again.');
  });
});
