// 017 (D-046): from what was heard to readings a person can check. Pure. The model only proposes
// words; every number, unit, limit and time is decided here, and a doubtful one is left empty.
import {
  bpProblems,
  bpUnusual,
  formatMl,
  formatValue,
  urineProblem,
  urineUnusual,
  valueProblem,
} from './measurements';
import type { DoseDraft } from './speechDoses';
import { addDays, localToUtc, utcToLocal } from './tz';

export const MAX_SECONDS = 60;
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_TEXT = 1000;
export const MAX_DRAFTS = 10;
export const MAX_DOSES = 20;
/** FR-1734: an entry with the same values this recent is pointed out. */
export const SAME_MS = 10 * 60_000;

/** What the language model returns: the person's own words, "" where nothing was said. */
export interface HeardReading {
  kind: 'urine' | 'bp' | 'other';
  item: string;
  amount: string;
  unit: string;
  top: string;
  bottom: string;
  pulse: string;
  time: string;
}
/** Phase B: a medicine, insulin or task said to be done, skipped, or marked by mistake. */
export interface HeardDose {
  item: string;
  action: 'given' | 'skipped' | 'undo';
  /** Which dose, when named: "morning", "8 o'clock". */
  slot: string;
  /** When it was given. */
  time: string;
}
export interface Understood {
  readings: HeardReading[];
  doses?: HeardDose[];
  notSaved: string[];
}

/** An Other item in force that takes entries (012). */
export interface SpeechItem {
  itemId: string;
  name: string;
  unit: string | null;
  range?: [number | null, number | null] | null;
}

export interface Draft {
  kind: 'urine' | 'bp' | 'custom';
  volumeMl: number | null;
  systolic: number | null;
  diastolic: number | null;
  pulse: number | null;
  itemId?: string;
  name?: string;
  unit?: string | null;
  range?: [number | null, number | null] | null;
  value: number | null;
  /** Null: the person picks it. */
  takenAt: string | null;
  /** Why something was left empty, in plain words. */
  ask: string[];
  /** FR-1734. */
  same?: { by: string; at: string };
  /** FR-1746: the check it also ticks. */
  dose?: { itemId: string; at: string; name: string; hhmm: string };
}

export interface SpeechRead {
  heard: string;
  drafts: Draft[];
  notSaved: string[];
  /** Phase B. */
  doses?: DoseDraft[];
  /** FR-1743: said, but marked before. */
  already?: string[];
}

// ---- Numbers ----

const ONES: Record<string, number> = Object.fromEntries(
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'
    .split(' ')
    .map((w, i) => [w, i]),
);
const TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
    // Google writes "one and a half" as "1 and 1/2" or "1½". Only these three: "120/80" is a BP.
    .replace(/½/g, ' 1/2')
    .replace(/¼/g, ' 1/4')
    .replace(/¾/g, ' 3/4')
    .replace(
      /(?<![\d/.])(?:(\d+)(?: and)? +)?(1\/2|1\/4|3\/4)(?![\d/])/g,
      (_, whole: string | undefined, part: string) =>
        String(Number(whole ?? 0) + { '1/2': 0.5, '1/4': 0.25, '3/4': 0.75 }[part]!),
    )
    .replace(/[-–—]/g, ' ')
    .match(/\d+(?:\.\d+)?|[a-z']+|[^\sa-z\d]/g) ?? [];

/** One number starting at `i`, and where it ends. "one thirty" is 130, as people say it. */
function numberAt(w: string[], i: number): { value: number; end: number } | null {
  let value: number;
  let j = i;
  const under100 = (k: number): { v: number; end: number } | null => {
    const t = TENS[w[k] ?? ''];
    if (t !== undefined) {
      const one = ONES[w[k + 1] ?? ''];
      return one && one < 10 ? { v: t + one, end: k + 2 } : { v: t, end: k + 1 };
    }
    const o = ONES[w[k] ?? ''];
    return o !== undefined ? { v: o, end: k + 1 } : null;
  };
  if (/^\d/.test(w[i] ?? '')) {
    value = Number(w[i]);
    j = i + 1;
  } else if (w[i] === 'half') {
    return { value: 0.5, end: i + 1 };
  } else {
    const a = w[i] === 'a' && w[i + 1] === 'hundred' ? { v: 1, end: i + 1 } : under100(i);
    if (!a) return null;
    value = a.v;
    j = a.end;
    let scaled = false;
    if (w[j] === 'thousand') {
      value *= 1000;
      j++;
      scaled = true;
      const h = under100(j);
      if (h && w[h.end] === 'hundred') {
        value += h.v * 100;
        j = h.end + 1;
      }
    } else if (w[j] === 'hundred') {
      value *= 100;
      j++;
      scaled = true;
    }
    const rest = under100(w[j] === 'and' && scaled ? j + 1 : j);
    if (scaled && rest) {
      value += rest.v;
      j = rest.end;
    } else if (!scaled && a.v < 10 && a.v > 0 && rest && rest.v >= 10) {
      value = a.v * 100 + rest.v; // "one thirty", "one twenty five"
      j = rest.end;
    }
    if (w[j] === 'point' && ONES[w[j + 1] ?? ''] !== undefined) {
      let digits = '';
      j++;
      while (ONES[w[j] ?? ''] !== undefined && ONES[w[j]!]! < 10) digits += ONES[w[j++]!];
      value = Number(`${value}.${digits}`);
    }
  }
  if (w[j] === 'and' && w[j + 1] === 'a' && w[j + 2] === 'half')
    return { value: value + 0.5, end: j + 3 };
  return { value, end: j };
}

/** Every number said, as digits or as words. */
export function numbersIn(text: string): number[] {
  const w = words(text);
  const out: number[] = [];
  for (let i = 0; i < w.length;) {
    const n = numberAt(w, i);
    if (n) {
      out.push(n.value);
      i = n.end;
    } else i++;
  }
  return out;
}

/** The one number in a field the model filled in, only if the person said it (FR-1722). */
function saidNumber(field: string, said: ReadonlySet<number>): number | null {
  const found = numbersIn(field);
  const n = found[0];
  return found.length === 1 && n !== undefined && said.has(n) ? n : null;
}

// ---- Units ----

const UNITS: [string, RegExp][] = [
  ['ml', /\b\d*(ml|mls|millilit(er|re)s?|cc|ccs|cubic centimet(er|re)s?)\b/],
  ['l', /\b\d*(l|litt?(er|re)s?)\b/],
  ['mg/dl', /\b(mg ?(\/|per) ?dl|milligrams? per decilit(er|re)s?)\b/],
  ['mmol/l', /\b(mmols?( ?(\/|per) ?(l|lit(er|re)))?|millimoles?( per lit(er|re))?)\b/],
  ['kg', /\b\d*(kgs?|kilos?|kilograms?)\b/],
  ['lb', /\b\d*(lbs?|pounds?)\b/],
  ['c', /(\b(celsius|centigrade)\b|° ?c\b|^c$)/],
  ['f', /(\bfahrenheit\b|° ?f\b|^f$)/],
  ['%', /(%|\bpercent\b)/],
  ['min', /\b\d*(mins?|minutes?)\b/],
  ['h', /\b\d*(hours?|hrs?)\b/],
  ['oz', /\b\d*(oz|ounces?)\b/],
  ['cup', /\bcups?\b/],
];
/** The unit a phrase names; null when it names none we know. "mmol/l" is not litres. */
export function unitIn(text: string): string | null {
  const t = text.toLowerCase().trim();
  for (const id of ['mg/dl', 'mmol/l']) if (UNITS.find(([u]) => u === id)![1].test(t)) return id;
  return UNITS.find(([, re]) => re.test(t))?.[0] ?? null;
}
const names = (text: string, unit: string) =>
  UNITS.find(([u]) => u === unit)![1].test(text.toLowerCase());

/** FR-1722: millilitres, or why the amount is left empty. */
function urineMl(h: HeardReading, text: string, said: ReadonlySet<number>): number | string {
  const n = saidNumber(h.amount, said);
  if (n === null) return 'Type the amount in mL.';
  // The unit is sometimes left inside the amount: "half a litre".
  const unit = unitIn(h.unit) ?? unitIn(h.amount);
  const litres = names(text, 'l');
  const ml = names(text, 'ml');
  if ((h.unit.trim() && !unit) || (unit && unit !== 'l' && unit !== 'ml'))
    return `Heard “${h.amount} ${h.unit}”. Type the amount in mL.`;
  // The unit must have been said too: "2 litres" read as "2 mL" is a thousand times wrong.
  if (unit === 'l') return litres ? Math.round(n * 1000) : 'Type the amount in mL.';
  if (litres && !ml) return 'Type the amount in mL.';
  return n;
}

// ---- Times ----

const HINT_AM = /\b(am|morning)\b/;
const HINT_PM = /\b(pm|afternoon|evening|tonight)\b/;
const NIGHT = /\bnight\b/;
/** Words that say a reading was not taken just now. */
const TIMED =
  /\b(yesterday|last night|ago|earlier|this (morning|afternoon|evening)|tonight|o'?clock|noon|midnight|(mon|tues|wednes|thurs|fri|satur|sun)day)\b|\b\d{1,2}([:.]\d{2})? ?(am|pm)\b|\bat (\d|(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b)/;
export const tidy = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([ap])\.? ?m\b\.?/g, '$1m')
    .replace(/(\d)(am|pm)\b/g, '$1 $2')
    .trim();

/** FR-1725: the instant, or why the person has to pick it. */
export function whenSaid(
  time: string,
  text: string,
  zone: string,
  now: number,
): { at: number } | { ask: string } {
  const PICK = { ask: 'When was this? Pick the time.' };
  const t = tidy(time);
  if (!t || /^(just |right )?now$|^today$/.test(t))
    return t || !TIMED.test(tidy(text)) ? { at: now } : PICK;
  // A time nobody said is not used. "8:00" for "8" is fine.
  const said = new Set(
    tidy(text)
      .replace(/[:.]/g, ' ')
      .split(' ')
      .flatMap((x) => numbersIn(x)),
  );
  for (const n of numbersIn(tidy(text))) said.add(n);
  const w = words(t.replace(/(\d)[:.](\d)/g, '$1 : $2'));
  const nums = numbersIn(w.join(' '));
  if (nums.some((n) => n !== 0 && n !== 0.5 && !said.has(n))) return PICK;

  if (/\bago\b/.test(t)) {
    const hour = /\b(hours?|hrs?)\b/.test(t);
    if (!hour && !/\b(minutes?|mins?)\b/.test(t)) return PICK;
    let n: number;
    if (/\bhalf an? hour\b/.test(t)) n = 0.5;
    else if (/^(about |around )?an? (hour|minute)\b/.test(t)) n = /and a half/.test(t) ? 1.5 : 1;
    else if (nums.length === 1) n = nums[0]!;
    else return PICK;
    return n > 0 && n <= (hour ? 24 : 600) ? { at: now - n * (hour ? 3_600_000 : 60_000) } : PICK;
  }
  if (/\b(tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)day|week|before yesterday)\b/.test(t))
    return PICK;

  const lastNight = /\blast night\b/.test(t);
  const back = lastNight || /\byesterday\b/.test(t);
  const today = utcToLocal(now, zone).date;
  const day = back ? addDays(today, -1) : today;
  let hour: number;
  let minute = 0;
  if (/\bnoon\b/.test(t)) hour = 12;
  else {
    if (nums.length === 0 || nums.length > 2 || /\bmidnight\b/.test(t)) return PICK;
    hour = nums[0]!;
    const past = /\b(half|quarter) (past|to|after)\b/.exec(t);
    if (past) {
      hour = nums.at(-1)!;
      minute = past[1] === 'half' ? 30 : past[2] === 'to' ? -15 : 15;
    } else if (/\b(past|to|before|after)\b/.test(t)) return PICK;
    else if (nums.length === 2) minute = nums[1]!;
    if (nums.length === 1 && hour >= 100) {
      // "eight thirty" is heard as one number.
      minute = hour % 100;
      hour = Math.floor(hour / 100);
    }
    if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour > 23 || minute > 59)
      return PICK;
  }
  const at = (h: number) =>
    localToUtc(day, `${String(h).padStart(2, '0')}:00`, zone) + minute * 60_000;
  let options: number[];
  if (/\bnoon\b/.test(t) || hour > 12 || hour === 0) options = [at(hour)];
  else {
    const am = hour % 12;
    const pm = am + 12;
    if (HINT_AM.test(t)) options = [at(am)];
    else if (HINT_PM.test(t)) options = [at(pm)];
    else if (NIGHT.test(t)) {
      if (hour < 6 || hour === 12) return PICK;
      options = [at(pm)];
    } else if (back) return { ask: 'Morning or evening? Pick the time.' };
    else options = [at(am), at(pm)];
  }
  const past = options.filter((o) => o <= now + 60_000);
  // Said without am or pm: the last time the clock showed it today.
  return past.length
    ? { at: Math.min(past.at(-1)!, now) }
    : { ask: 'That time has not happened yet. Pick the time.' };
}

// ---- Readings ----

export const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** 014 FR-1420's rule: an exact name wins; otherwise the only one that contains the words. */
export function matchItem<T extends { name: string }>(name: string, items: readonly T[]): T | null {
  const want = plain(name);
  if (!want) return null;
  const exact = items.filter((i) => plain(i.name) === want);
  if (exact.length) return exact.length === 1 ? exact[0]! : null;
  const near = items.filter((i) => ` ${plain(i.name)} `.includes(` ${want} `));
  return near.length === 1 ? near[0]! : null;
}

const NEGATED = /\b(no|not|nothing|never|none|without)\b|n't\b/;

const blank = {
  volumeMl: null,
  systolic: null,
  diastolic: null,
  pulse: null,
  value: null,
} as const;

/** FR-1720 to FR-1727: the cards to check, and what was heard but not used. */
export function toDrafts(
  text: string,
  understood: Understood,
  items: readonly SpeechItem[],
  zone: string,
  now: number,
): { drafts: Draft[]; notSaved: string[] } {
  const said = new Set(numbersIn(text));
  // "four hundred" is often heard as "for 100", and "two hundred" as "to 100". Which one was said
  // cannot be told, so the number is left for the person.
  for (const m of text.toLowerCase().matchAll(/\b(?:for|to|too) (100|1,?000|a hundred|hundred)\b/g))
    said.delete(m[1]!.endsWith('hundred') ? 100 : Number(m[1]!.replace(',', '')));
  const drafts: Draft[] = [];
  const notSaved = understood.notSaved.map((s) => s.trim()).filter(Boolean);
  // "85 over 130" stays in that order, whatever the model made of it: the limits then refuse it.
  const pairs = [
    ...words(text)
      .join(' ')
      .matchAll(/(\d+) (?:over|\/|by) (\d+)/g),
  ].map((m) => [Number(m[1]), Number(m[2])]);

  for (const h of understood.readings) {
    const ask: string[] = [];
    const when = whenSaid(h.time, text, zone, now);
    const takenAt = 'at' in when ? new Date(when.at).toISOString() : null;
    let draft: Draft;
    if (h.kind === 'urine') {
      if (!h.amount.trim() && NEGATED.test(text.toLowerCase())) continue; // FR-1726
      const ml = urineMl(h, text, said);
      if (typeof ml === 'string') ask.push(ml);
      draft = {
        ...blank,
        kind: 'urine',
        volumeMl: typeof ml === 'number' ? ml : null,
        takenAt,
        ask,
      };
    } else if (h.kind === 'bp') {
      let systolic = saidNumber(h.top, said);
      let diastolic = saidNumber(h.bottom, said);
      const pulse = saidNumber(h.pulse, said);
      if (
        systolic === null &&
        diastolic === null &&
        (NEGATED.test(text.toLowerCase()) || !h.top.trim())
      )
        continue;
      if (pairs.some(([a, b]) => a === diastolic && b === systolic && a !== b))
        [systolic, diastolic] = [diastolic, systolic];
      if (systolic === null) ask.push('Type the top number.');
      if (diastolic === null) ask.push('Type the bottom number.');
      if (pulse === null && h.pulse.trim()) ask.push('Type the pulse, or leave it empty.');
      draft = { ...blank, kind: 'bp', systolic, diastolic, pulse, takenAt, ask };
    } else {
      const item = matchItem(h.item, items);
      if (!item) {
        notSaved.push([h.item, h.amount, h.unit].filter((x) => x.trim()).join(' ') || text);
        continue;
      }
      let value: number | null = null;
      if (item.unit) {
        value = saidNumber(h.amount, said);
        const heard = unitIn(h.unit) ?? unitIn(h.amount);
        if (value === null) {
          if (NEGATED.test(text.toLowerCase())) continue;
          ask.push(`Type the number in ${item.unit}.`);
        } else if (heard && unitIn(item.unit) && heard !== unitIn(item.unit)) {
          ask.push(`Heard “${h.amount} ${h.unit}”. Type the number in ${item.unit}.`);
          value = null;
        }
      } else if (NEGATED.test(text.toLowerCase())) continue;
      draft = {
        ...blank,
        kind: 'custom',
        itemId: item.itemId,
        name: item.name,
        unit: item.unit,
        range: item.range ?? null,
        value,
        takenAt,
        ask,
      };
    }
    if ('ask' in when) draft.ask.push(when.ask);
    const twin = drafts.some((d) => JSON.stringify(d) === JSON.stringify(draft));
    if (twin) continue;
    if (drafts.length === MAX_DRAFTS) notSaved.push(draftTitle(draft));
    else drafts.push(draft);
  }
  return { drafts, notSaved: [...new Set(notSaved)] };
}

export const draftName = (d: Draft) =>
  d.kind === 'urine' ? 'Urine' : d.kind === 'bp' ? 'Blood pressure' : d.name!;

/** "100 mL", "130/85", "98.6 °F" or "Done"; "–" for a missing number. */
export function draftValue(d: Draft): string {
  if (d.kind === 'urine') return d.volumeMl === null ? '– mL' : formatMl(d.volumeMl);
  if (d.kind === 'bp') return `${d.systolic ?? '–'}/${d.diastolic ?? '–'}`;
  return d.unit ? `${d.value === null ? '–' : formatValue(d.value)} ${d.unit}` : 'Done';
}
export const draftTitle = (d: Draft) => `${draftName(d)} ${draftValue(d)}`;

/** FR-1723, FR-1724: the first thing that stops this card being saved. */
export function draftProblem(d: Draft): string | null {
  const p =
    d.kind === 'urine'
      ? urineProblem(d.volumeMl)
      : d.kind === 'bp'
        ? (Object.values(bpProblems(d.systolic, d.diastolic, d.pulse))[0] ?? null)
        : valueProblem(d.value, d.unit ?? null, d.range ?? null);
  return p ?? (d.takenAt === null ? 'Pick a time.' : null);
}

/** FR-1732: far from usual, still allowed (004 FR-334, FR-335). */
export const draftUnusual = (d: Draft): boolean =>
  d.kind === 'urine'
    ? urineUnusual(d.volumeMl)
    : d.kind === 'bp' && bpUnusual(d.systolic, d.diastolic, d.pulse);
