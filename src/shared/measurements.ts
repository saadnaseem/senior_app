import type { AsNeededLimits, Given } from './asNeeded';
// Limits for readings (004). The app records numbers and never judges them (FR-309).

export const BP = { sysMin: 50, sysMax: 260, diaMin: 30, diaMax: 160, pulseMin: 30, pulseMax: 220 };
export const URINE = { min: 1, max: 2000 };
/** FR-352 (IMP-302): the quick amounts on the urine sheet until an admin sets the family's own. */
export const QUICK_VOLUMES = [100, 200, 300, 400];

/** FR-352: four whole amounts, each 1 to 2,000 mL, rising. Null when fine. */
export function urineAmountsProblem(amounts: readonly (number | null)[]): string | null {
  const n = (v: number) => formatNumber(v);
  if (
    amounts.length !== QUICK_VOLUMES.length ||
    amounts.some((a) => a === null || !Number.isInteger(a) || a < URINE.min || a > URINE.max)
  )
    return `Whole numbers, ${n(URINE.min)} to ${n(URINE.max)}.`;
  if (amounts.some((a, i) => i > 0 && a! <= amounts[i - 1]!)) return 'Smallest first.';
  return null;
}

/** FR-352: the amounts as stored on the circle (a JSON list), or the defaults. */
export function urineAmountsOf(stored: string | null | undefined): number[] {
  if (!stored) return QUICK_VOLUMES;
  try {
    const list: unknown = JSON.parse(stored);
    if (Array.isArray(list) && !urineAmountsProblem(list as number[])) return list as number[];
  } catch {
    // unreadable: the defaults
  }
  return QUICK_VOLUMES;
}

/** FR-352: "100, 200, 300, 400 mL". */
export const urineAmountsText = (amounts: readonly number[]) =>
  `${amounts.map((a) => formatNumber(a)).join(', ')} mL`;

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
  /** 012 FR-1112. */
  range?: [number | null, number | null] | null;
  /**
   * 013 FR-1303 (D-031): an as-needed medicine's limits, and its doses in the 24 hours before now
   * (or the end of a past day), newest first. Absent for Other items.
   */
  asNeeded?: (AsNeededLimits & { recent: Given[] }) | null;
  /** 013: a medicine's entries (as needed, even after it stopped) read "Given". */
  medicine?: boolean;
  /** 013: its dose text ("500 mg"). */
  doseText?: string | null;
  entries: Measurement[];
}

export const VALUE = { min: -1_000_000, max: 1_000_000 };
export const NOTE_MAX = 80;
/**
 * 004 FR-351 (IMP-304): the "Note" pick of Add a reading is an Other item named Note with no
 * unit; its entries are the note itself, so they take a longer text.
 */
export const NOTE_ITEM_MAX = 200;
export const isNoteItem = (i: { name: string; unit?: string | null }): boolean =>
  !i.unit && i.name.trim().toLocaleLowerCase('en') === 'note';
export const noteMaxFor = (i: { name: string; unit?: string | null }): number =>
  isNoteItem(i) ? NOTE_ITEM_MAX : NOTE_MAX;
/** Counted in characters, as the field's counter does. */
export const noteTooLong = (note: string | null | undefined, max: number): boolean =>
  [...(note ?? '').trim()].length > max;

/**
 * FR-1104: a number when the item has a unit, nothing when it does not. FR-1112: inside the
 * item's own limits when it has them (Blood sugar 20 to 600).
 */
export function valueProblem(
  value: number | null,
  unit: string | null,
  range: [number | null, number | null] | null = null,
): string | null {
  if (!unit) return value === null ? null : 'This item has no unit, so it takes no number.';
  if (value === null || !Number.isFinite(value)) return `Enter a number in ${unit}.`;
  const [lo, hi] = range ?? [null, null];
  // 004 FR-350 (IMP-228): the item's own limits first, so a slip of the finger names them.
  if ((lo !== null && value < lo) || (hi !== null && value > hi)) {
    const n = (v: number) => formatNumber(v); // FR-332: "1,000 to 5,000 mL"
    if (lo !== null && hi !== null) return `Enter ${n(lo)} to ${n(hi)} ${unit}.`;
    return lo !== null ? `Enter ${n(lo)} ${unit} or more.` : `Enter up to ${n(hi!)} ${unit}.`;
  }
  if (value < VALUE.min || value > VALUE.max)
    return `Enter ${formatNumber(VALUE.min)} to ${formatNumber(VALUE.max)} ${unit}.`;
  return null;
}

/**
 * 012 FR-1115 (IMP-342): a typed number. A comma may be a decimal point ("7,5"), but "1,200" is
 * how this app itself prints one thousand two hundred: it is never guessed to be 1.2, and comes
 * back as not a number, so the field asks again. Empty is null.
 */
export function typedNumber(text: string): number | null {
  const t = text.trim();
  if (t === '') return null;
  if (/^\d{1,3}(,\d{3})+$/.test(t)) return NaN;
  return Number(t.replace(',', '.'));
}

/**
 * FR-332 (improvements IMP-053): the one number format on screen and in the printed report.
 * A thousands comma, up to 3 decimals, never "-0". The CSV export keeps raw numbers (011).
 */
export const formatNumber = (v: number) => {
  const r = Math.round(v * 1000) / 1000;
  return (r === 0 ? 0 : r).toLocaleString('en', { maximumFractionDigits: 3 });
};
export const formatValue = formatNumber;

/** FR-332: "4,250 mL". */
export const formatMl = (ml: number) => `${formatNumber(ml)} mL`;

/** "120 mg/dL", or "Done" for an item with no unit (FR-1104). FR-1111: never judged. */
export const entryText = (value: number | null | undefined, unit: string | null | undefined) =>
  unit && value !== null && value !== undefined ? `${formatValue(value)} ${unit}` : 'Done';

type BpField = 'systolic' | 'diastolic' | 'pulse';

/** FR-301/FR-308 (IMP-274): what is wrong with each field; empty when the reading is fine. */
export function bpProblems(
  systolic: number | null,
  diastolic: number | null,
  pulse: number | null,
): Partial<Record<BpField, string>> {
  const inside = (n: number | null, min: number, max: number) =>
    n !== null && Number.isInteger(n) && n >= min && n <= max;
  // 004 FR-350 (IMP-228): "120.5" is in range, so the range alone does not say what is wrong.
  const whole = (n: number | null) =>
    n !== null && Number.isFinite(n) && !Number.isInteger(n) ? 'whole numbers, ' : '';
  const p: Partial<Record<BpField, string>> = {};
  if (!inside(systolic, BP.sysMin, BP.sysMax))
    p.systolic = `Top number: ${whole(systolic)}${BP.sysMin} to ${BP.sysMax}.`;
  if (!inside(diastolic, BP.diaMin, BP.diaMax))
    p.diastolic = `Bottom number: ${whole(diastolic)}${BP.diaMin} to ${BP.diaMax}.`;
  if (!p.systolic && !p.diastolic && systolic! <= diastolic!)
    p.diastolic = 'The top number should be higher than the bottom one.';
  if (pulse !== null && !inside(pulse, BP.pulseMin, BP.pulseMax))
    p.pulse = `Pulse: ${whole(pulse)}${BP.pulseMin} to ${BP.pulseMax}, or leave it empty.`;
  return p;
}

/**
 * 004 FR-334 (improvements IMP-054): numbers far from usual readings, still allowed, get a
 * "check you typed it right" step before saving. Only a typo check: it never says what to do.
 */
export const BP_USUAL = {
  sysLow: 80,
  sysHigh: 200,
  diaLow: 45,
  diaHigh: 120,
  pulseLow: 40,
  pulseHigh: 150,
};
export function bpUnusual(
  systolic: number | null,
  diastolic: number | null,
  pulse: number | null,
): boolean {
  if (systolic === null || diastolic === null) return false;
  const u = BP_USUAL;
  return (
    systolic >= u.sysHigh ||
    systolic <= u.sysLow ||
    diastolic >= u.diaHigh ||
    diastolic <= u.diaLow ||
    (pulse !== null && (pulse >= u.pulseHigh || pulse <= u.pulseLow))
  );
}

/** 004 FR-335 (improvements IMP-079): a typed amount over this asks "Check the number" once. */
export const URINE_USUAL_MAX = 1000;
export const urineUnusual = (volumeMl: number | null): boolean =>
  volumeMl !== null && volumeMl > URINE_USUAL_MAX;

/** FR-302/FR-308. */
export function urineProblem(volumeMl: number | null): string | null {
  if (
    volumeMl === null ||
    !Number.isInteger(volumeMl) ||
    volumeMl < URINE.min ||
    volumeMl > URINE.max
  )
    // FR-350 (IMP-228): "150.5" is refused for its half, not its size.
    return `Amount in mL: whole numbers, ${formatNumber(URINE.min)} to ${formatNumber(URINE.max)}.`;
  return null;
}

export const reading = (m: {
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
}) => `${m.systolic}/${m.diastolic}${m.pulse !== null ? ` · pulse ${m.pulse}` : ''}`;

/**
 * 004 FR-340 (D-026): a reading at or above the family's own limit (either number). The app
 * sets no limit of its own and says nothing about what a reading means.
 */
export function overBpLimit(
  systolic: number,
  diastolic: number,
  limit: { systolic: number | null; diastolic: number | null } | null | undefined,
): boolean {
  if (!limit) return false;
  return (
    (limit.systolic !== null && systolic >= limit.systolic) ||
    (limit.diastolic !== null && diastolic >= limit.diastolic)
  );
}

/** "180/120", "180/–" or "–/120": the limit in words. */
export function bpLimitText(limit: { systolic: number | null; diastolic: number | null }): string {
  return `${limit.systolic ?? '–'}/${limit.diastolic ?? '–'}`;
}

/** 004 FR-341 / 012 FR-1113: the anytime Blood sugar item Today adds on first use. */
export const SUGAR_ITEM = {
  name: 'Blood sugar',
  unit: 'mg/dL',
  range: [20, 600] as [number, number],
};

/**
 * 004 FR-341: an item that already records blood sugar as a number: its unit is mg/dL, or its
 * name says blood sugar or glucose and it has a unit. A "Done"-only item does not count.
 */
export function isSugar(i: { name: string; unit?: string | null }): boolean {
  const unit = (i.unit ?? '').trim().toLowerCase();
  return unit === 'mg/dl' || (unit !== '' && /\b(blood sugar|glucose)\b/i.test(i.name));
}

/** 004 FR-348 (IMP-274): what was saved, for "Saved 130/85.". Other entries say their name too. */
export const savedWords = {
  bp: (systolic: number, diastolic: number) => `${systolic}/${diastolic}`,
  urine: (ml: number) => formatMl(ml),
  custom: (name: string, value: number | null, unit: string | null) =>
    unit ? `${name} ${entryText(value, unit)}` : name,
};
