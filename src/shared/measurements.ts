// Limits for readings (004). The app records numbers and never judges them (FR-309).

export const BP = { sysMin: 50, sysMax: 260, diaMin: 30, diaMax: 160, pulseMin: 30, pulseMax: 220 };
export const URINE = { min: 1, max: 2000 };
export const QUICK_VOLUMES = [100, 200, 300, 400];

export interface Measurement {
  id: string;
  kind: 'bp' | 'urine';
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volumeMl: number | null;
  takenAt: string;
  by: string;
}

type BpField = 'systolic' | 'diastolic' | 'pulse';

/** FR-301/FR-308: the first problem with a reading, or null. */
export function bpProblem(
  systolic: number | null,
  diastolic: number | null,
  pulse: number | null,
): { field: BpField; message: string } | null {
  const whole = (n: number | null) => n !== null && Number.isInteger(n);
  if (!whole(systolic) || systolic! < BP.sysMin || systolic! > BP.sysMax)
    return { field: 'systolic', message: `Top number: ${BP.sysMin} to ${BP.sysMax}.` };
  if (!whole(diastolic) || diastolic! < BP.diaMin || diastolic! > BP.diaMax)
    return { field: 'diastolic', message: `Bottom number: ${BP.diaMin} to ${BP.diaMax}.` };
  if (systolic! <= diastolic!)
    return { field: 'diastolic', message: 'The top number should be higher than the bottom one.' };
  if (pulse !== null && (!whole(pulse) || pulse < BP.pulseMin || pulse > BP.pulseMax))
    return {
      field: 'pulse',
      message: `Pulse: ${BP.pulseMin} to ${BP.pulseMax}, or leave it empty.`,
    };
  return null;
}

/** FR-302/FR-308. */
export function urineProblem(volumeMl: number | null): string | null {
  if (
    volumeMl === null ||
    !Number.isInteger(volumeMl) ||
    volumeMl < URINE.min ||
    volumeMl > URINE.max
  )
    return `Amount in mL: ${URINE.min} to ${URINE.max}.`;
  return null;
}

export const reading = (m: {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
}) => `${m.systolic}/${m.diastolic}${m.pulse !== null ? ` · pulse ${m.pulse}` : ''}`;
