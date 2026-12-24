// 002 FR-104 (IMP-316): which insulin it is comes from the person, never from the app.
import { describe, expect, it } from 'vitest';
import { DEFAULT_NAME, nextHighAlert, unnamedInsulin } from '../../src/shared/schedule';
import { canGiveAll, isHighAlert, type Dose } from '../../src/shared/today';

describe('002 FR-104 insulin names', () => {
  it('FR-104: an insulin needs a name typed by the member; only BP check has one filled in', () => {
    expect(DEFAULT_NAME).toEqual({ insulin: '', medicine: '', bp: 'BP check', custom: '' });
  });

  it('FR-104: only a bare "Insulin" on an insulin item asks which one it is', () => {
    expect(unnamedInsulin('insulin', ' insulin ')).toBe(true);
    expect(unnamedInsulin('insulin', 'Lantus')).toBe(false);
    expect(unnamedInsulin('insulin', 'Insulin glargine')).toBe(false);
    expect(unnamedInsulin('insulin', '')).toBe(false);
    expect(unnamedInsulin('medicine', 'Insulin')).toBe(false);
  });

  it('FR-104, FR-147: an insulin item stays high-alert whatever name is on the pen', () => {
    for (const name of ['Insulin', 'Lantus', 'Fiasp', 'Ryzodeg', 'the blue pen']) {
      const highAlert = nextHighAlert('insulin', name, null, { name: 'Insulin', highAlert: null });
      const item = { kind: 'insulin' as const, name, highAlert };
      expect(isHighAlert(item), name).toBe(true);
      expect(canGiveAll({ ...item, record: null } as Dose), name).toBe(false);
    }
  });
});
