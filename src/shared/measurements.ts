// Limits for readings (004). The app records numbers and never judges them (FR-309).

export const BP = { sysMin: 50, sysMax: 260, diaMin: 30, diaMax: 160, pulseMin: 30, pulseMax: 220 };
export const URINE = { min: 1, max: 2000 };
export const QUICK_VOLUMES = [100, 200, 300, 400];

export interface Measurement {
  id: string;
  kind: 'bp' | 'urine' | 'custom';
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  volumeMl: number | null;
  takenAt: string;
  by: string;
  /** 012: custom entries only. */
  itemId?: string;
  name?: string;
  value?: number | null;
  unit?: string | null;
  note?: string | null;
}

/** 012: a custom item on Today or a past day, in its own section, with that day's entries. */
export interface LogItem {
  itemId: string;
  name: string;
  unit: string | null;
  entries: Measurement[];
}

export const VALUE = { min: -1_000_000, max: 1_000_000 };
export const NOTE_MAX = 80;

/** FR-1104: a number when the item has a unit, nothing when it does not. */
export function valueProblem(value: number | null, unit: string | null): string | null {
  if (!unit) return value === null ? null : 'This item has no unit, so it takes no number.';
  if (value === null || !Number.isFinite(value) || value < VALUE.min || value > VALUE.max)
    return `Enter a number in ${unit}.`;
  return null;
}

export const formatValue = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return (r === 0 ? 0 : r).toLocaleString('en', { maximumFractionDigits: 3 }); // never "-0"
};

/** "120 mg/dL", or "Done" for an item with no unit (FR-1104). FR-1111: never judged. */
export const entryText = (value: number | null | undefined, unit: string | null | undefined) =>
  unit && value !== null && value !== undefined ? `${formatValue(value)} ${unit}` : 'Done';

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
