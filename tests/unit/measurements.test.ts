import { describe, expect, it } from 'vitest';
import { bpProblem, reading, urineProblem } from '../../src/shared/measurements';

describe('CK-41 measurement limits', () => {
  it('FR-301/FR-308: BP ranges, top above bottom, pulse optional', () => {
    expect(bpProblem(132, 84, 72)).toBeNull();
    expect(bpProblem(132, 84, null)).toBeNull();
    expect(bpProblem(120, 130, null)?.message).toBe(
      'The top number should be higher than the bottom one.',
    );
    expect(bpProblem(49, 30, null)?.field).toBe('systolic');
    expect(bpProblem(261, 80, null)?.field).toBe('systolic');
    expect(bpProblem(120, 29, null)?.field).toBe('diastolic');
    expect(bpProblem(120, 80, 29)?.field).toBe('pulse');
    expect(bpProblem(120, 80, 221)?.field).toBe('pulse');
    expect(bpProblem(120.5, 80, null)?.field).toBe('systolic');
  });

  it('FR-302/FR-308: urine 1–2000 mL whole numbers', () => {
    expect(urineProblem(250)).toBeNull();
    expect(urineProblem(0)).toBe('Amount in mL: 1 to 2000.');
    expect(urineProblem(2001)).not.toBeNull();
    expect(urineProblem(null)).not.toBeNull();
  });

  it('reading text', () => {
    expect(reading({ systolic: 132, diastolic: 84, pulse: 72 })).toBe('132/84 · pulse 72');
    expect(reading({ systolic: 132, diastolic: 84, pulse: null })).toBe('132/84');
  });
});
