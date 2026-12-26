// 017 phase B: from what was heard to doses a person can check. Pure. The model names the words;
// which dose, whether it is safe and what to ask are decided here (FR-1740 to FR-1746).
import {
  MAX_DOSES,
  matchItem,
  numbersIn,
  plain,
  tidy,
  whenSaid,
  type Draft,
  type HeardDose,
} from './speech';
import {
  canGiveAll,
  durationText,
  EARLY_CONFIRM_MIN,
  givenAtProblem,
  isHighAlert,
  lastGivenOf,
  LATE_CONFIRM_MIN,
  markTiming,
  undoAsks,
  type Dose,
} from './today';
import { HORIZON_MS } from './alerts';
import { addDays, careDate, formatHHMM, utcToLocal } from './tz';

export interface DoseDraft {
  action: 'given' | 'skipped' | 'undo';
  itemId: string;
  name: string;
  doseText: string | null;
  /** The dose's own instant; null for an as-needed medicine. */
  at: string | null;
  /** When it was given; null while the person still has to say, and for Skip and Undo. */
  takenAt: string | null;
  /** Undo: the entry to take off. */
  recordId?: string;
  /** FR-1742: what to be sure of first. Save waits for a yes. */
  check: string | null;
  /** FR-1742: "When was it given?" */
  askWhen?: string;
  /** Reasons to check that do not depend on the time, and a high-alert item's last dose. */
  why?: string;
  last?: string;
  /** As needed: which question `check` is, and, once answered yes, the one that was answered. */
  checkId?: string;
  confirmed?: string;
  /** FR-1740: more than one dose fits; the person picks one. */
  choices?: DoseDraft[];
}

/** An as-needed medicine (013), with the question a dose now would raise. */
export interface SpokenPrn {
  itemId: string;
  name: string;
  doseText: string | null;
  highAlert?: boolean;
}

export interface DoseWorld {
  /** All of today's doses, and all of yesterday's. */
  today: Dose[];
  yesterday: Dose[];
  prn: SpokenPrn[];
  zone: string;
  now: number;
  meId: string;
}

/** What Speak can mark by name: anything ticked with one tap. */
export const isTask = (d: Pick<Dose, 'kind' | 'unit'>) =>
  d.kind === 'medicine' || d.kind === 'insulin' || (d.kind === 'custom' && !d.unit);

/** Several at once. "A pill" is one, and which one has to be asked. */
const GROUP = /\b(all|everything|medicines|medications|meds|pills|tablets)\b/;
const ONE = /\b(medicine|medication|pill|tablet|capsule|dose)\b/;
/** These words mean medicines only, not an exercise or a task. */
const MEDS = /\b(medicines?|medications?|meds|pills?|tablets?)\b/;
/**
 * FR-1741: a group is taken as said only when the person's own words are all from this list. "Some
 * of", "two pills", "his heart pills", "except the blue one": any other word, and each one is asked.
 */
const PLAIN_WORDS = new Set(
  (
    'all of the his him her my our dad dads father s he she i we has have had took taken take got gotten given gave give ' +
    'were was are is been be done finished completed today this morning afternoon evening night tonight ' +
    'breakfast lunch dinner bedtime now just to on time already everything medicines medications meds pills tablets ' +
    'and also okay ok so yes please mark as marked at in for with am pm noon o clock last yesterday insulin ' +
    'but except apart from other than excluding minus not did refused skipped'
  ).split(' '),
);
/** Said of a dose that went well. */
const FINE = /\b(with )?(no|without( any)?) (problems?|troubles?|issues?|fuss|complaints?)\b/g;
const INSULIN = /\binsulins?\b/;
const NOT =
  /\b(no|not|never|without|cannot|(did|has|have|had|was|were|is|does|do|wo|could|would)nt)\b|n['’]t\b/;
const PLAN =
  /\?|\b(should|need|needs|remind|will|going to|about to|supposed to|have to|has to|must|forgot|later|tomorrow|don['’]?t|if|tell me|can i|do i)\b|^\W*when\b/;
const SKIP = /\b(skip\w*|refus\w*|held|hold\w*|declin\w*|miss(ed)?|spat|spit)\b/;
const NOT_SO =
  /(\bnot|\bnever|n['’]?t) (\w+ )?(refus|skip|miss|h[eo]ld|declin|undo|untick|unmark|remov|take off)/;
const EXCEPT = /\b(but|except(?: for)?|apart from|other than|excluding|minus)\b([^.;!?]*)/g;
/** "He has not taken it", "sorry, I did not": about whatever was named before. */
const BACK_NOT =
  /\b(take|taken|took|give|given|gave|get|got|have|swallow|apply|applied|inject(ed)?|done)\b.*\b(it|that|them|those)\b|(\b(did|has|have|was|were) not|n['’]?t)( (taken|given|done))?\W*$/;
/** FR-1745: a dose is ready to save only when the words plainly say it was given… */
const GIVEN =
  /\b(gave|given|give|got|took|taken|take|had|applied|injected|provided|administered|done|finished|completed|did)\b/;
/** …and nothing in the note casts doubt on it. Otherwise its card asks. */
const DOUBT =
  /\b(actually|wait|waiting|sorry|refus\w*|instead|nobody|no one|none|pending|due|away|left|remaining|only|almost|half|partly|maybe|think|probably|not sure|no|nope|missed|hold|held|spat|spit|vomit\w*|threw up)\b/;
const QUESTION = /^\W*(did|was|were|is|are|has|have|does|do|who|why|how)\b/;
/** "I gave it at 8." */
const BACK_YES =
  /\b(gave|took|applied|injected|given|taken) (him |her )?(it|them)\b|\b(it|they) (was|were|is|are) (given|taken|applied|injected|done)\b/;
const VERB =
  /\b(gave|give|given|got|took|take|taken|had|has|have|applied|injected|provided|administered|done|did|finished|completed|marked?|skip(ped)?|refused|undo|ticked?)\b/;
/** Words in a name that say nothing about which one it is. */
const COMMON =
  /^(insulin|insulins|tablets?|pills?|medicines?|capsules?|units?|mg|ml|the|and|\d+\w*)$/;

type Named = { itemId: string; name: string; kind: string; highAlert?: boolean };
const isInsulin = (i: Named) => i.kind === 'insulin' || isHighAlert({ kind: '', name: i.name });

const SLOT_WORD =
  /^(morning|noon|midday|lunch|afternoon|evening|dinner|night|bedtime|breakfast|daily)$/;

/**
 * Whether the person themself said this name, not only the model. For insulin and other high-alert
 * medicines a shared everyday word is not enough (FR-1741): "blood pressure" is not "Blood thinner",
 * and "morning medicines" is not "Morning insulin".
 */
function wasNamed(i: Named, text: string): boolean {
  const said = new Set(plain(text).split(' '));
  const all = plain(i.name).split(' ');
  const own = all.filter((w) => w.length > 2 && !COMMON.test(w) && !SLOT_WORD.test(w));
  const times = all.filter((w) => SLOT_WORD.test(w));
  if (!own.length) {
    const core = all.filter((w) => !SLOT_WORD.test(w));
    return core.some((w) => said.has(w)) && times.every((w) => said.has(w));
  }
  if (!isInsulin(i) && !isHighAlert(i)) return own.some((w) => said.has(w));
  return (
    own.every((w) => said.has(w)) ||
    own.some((w) => said.has(w) && (isHighAlert({ kind: '', name: w }) || said.has('insulin')))
  );
}

/** "I gave metformin and aspirin but not insulin": the parts that each say one thing. */
function clauses(text: string): string[] {
  const out: string[] = [];
  for (const part of text.toLowerCase().split(/(?<=[.;!?,])\s+|\bbut\b/)) {
    let open = '';
    const mine: string[] = [];
    for (const bit of part.split(/\band\b/)) {
      open = open ? `${open} and ${bit}` : bit;
      if (!VERB.test(bit)) continue;
      mine.push(open);
      open = '';
    }
    if (open && mine.length) mine[mine.length - 1] += ` and ${open}`;
    else if (open) mine.push(open);
    out.push(...mine.filter((m) => m.trim()));
  }
  return out;
}

const HOURS: [RegExp, number, number][] = [
  [/\b(morning|breakfast)\b/, 4, 12],
  [/\b(noon|midday|lunch)\b/, 11, 15],
  [/\bafternoon\b/, 12, 17],
  [/\b(evening|dinner|supper)\b/, 16, 22],
  [/\b(night|tonight|bed ?time)\b/, 19, 28],
];

/** Whether a dose is at the time named ("morning", "8 o'clock"); null when no time was named. */
function atSlot(slot: string): ((hhmm: string) => boolean) | null {
  const t = tidy(slot);
  const [n, m] = numbersIn(t.replace(/(\d)[:.](\d)/g, '$1 $2').replace(/o['’]?clock/g, ''));
  const span = HOURS.filter(([re]) => re.test(t));
  if (n !== undefined && Number.isInteger(n)) {
    const hour = n >= 100 ? Math.floor(n / 100) : n;
    const minute = n >= 100 ? n % 100 : (m ?? 0);
    const am = /\b(am|morning)\b/.test(t);
    const pm = /\b(pm|afternoon|evening)\b/.test(t);
    return (hhmm) => {
      const [h, mm] = hhmm.split(':').map(Number) as [number, number];
      if (mm !== minute || h % 12 !== hour % 12) return false;
      return hour > 12 ? h === hour : am ? h < 12 : pm ? h >= 12 : true;
    };
  }
  if (!span.length) return null;
  return (hhmm) => {
    const h = Number(hhmm.slice(0, 2));
    return span.some(([, from, to]) => (h >= from && h < to) || (h + 24 >= from && h + 24 < to));
  };
}

const SURE = 'Was this one given?';
/** Yesterday, said as such: "now" would be wrong for it. */
const BACK = /\b(yesterday|last night)\b/;
/** FR-1742: "this morning" names a part of today and no time. */
const PART_OF_TODAY =
  /^((in|at|during) )?(this |the |today )?(morning|noon|midday|afternoon|evening|night|tonight|breakfast|lunch|dinner|bed ?time)$/;

const isOpen = (d: Dose) => !d.record && !d.movedTo;

export function toDoses(
  text: string,
  heard: readonly HeardDose[],
  w: DoseWorld,
): { doses: DoseDraft[]; already: string[]; notSaved: string[] } {
  const { zone, now } = w;
  const doses: DoseDraft[] = [];
  const already: string[] = [];
  const notSaved: string[] = [];
  const parts = clauses(text.toLowerCase().replace(FINE, ' '));
  const clock = (iso: string) => formatHHMM(utcToLocal(iso, zone).hhmm);
  const today = careDate(now, zone);
  const label = (d: Dose) =>
    `${d.name} ${formatHHMM(d.hhmm)}${careDate(d.at, zone) === today ? '' : ' yesterday'}`;
  const all = [...w.yesterday, ...w.today].filter(isTask);
  // As on Today: yesterday's doses only while their alerts still go out (003 FR-217).
  const near = all.filter(
    (d) => careDate(d.at, zone) === today || now - Date.parse(d.at) <= HORIZON_MS,
  );
  const names = new Map<string, Named>();
  for (const d of all) names.set(d.itemId, d);
  for (const p of w.prn) names.set(p.itemId, { ...p, kind: 'medicine' });
  const items = [...names.values()];

  const giveDraft = (d: Dose, h: HeardDose, clause: string, unsure = false): DoseDraft => {
    const why: string[] = unsure ? [SURE] : [];
    if (d.alsoGiven)
      why.push(
        `${d.alsoGiven.by} already gave it at ${
          d.alsoGiven.givenAt ? clock(d.alsoGiven.givenAt) : formatHHMM(d.alsoGiven.hhmm)
        }.`,
      );
    if (d.undone?.status === 'given')
      why.push(
        `${d.undone.by} marked it given at ${clock(d.undone.givenAt ?? d.undone.at)}, then ${d.undone.undoneBy} undid it.`,
      );
    const units = unitsFor(d, text);
    const chart = d.doseText ? unitsSaid(d.doseText) : [];
    if (units.length && chart.length === 1 && units.some((u) => u !== chart[0]))
      why.push(`You said ${units.join(' and ')} units. The chart says ${chart[0]} units.`);
    const last = isHighAlert(d) ? lastGivenOf(d.itemId, [...w.yesterday, ...w.today]) : null;
    const draft: DoseDraft = {
      action: 'given',
      itemId: d.itemId,
      name: d.name,
      doseText: d.doseText,
      at: d.at,
      takenAt: null,
      check: null,
      ...(why.length ? { why: why.join(' ') } : {}),
      ...(isHighAlert(d)
        ? {
            last: last
              ? `Last given by ${last.by} at ${clock(last.at)}${careDate(last.at, zone) === today ? '' : ' yesterday'}.`
              : 'Not given today or yesterday.',
          }
        : {}),
    };
    // A dose named by its time ("the 8 o'clock one") says nothing about when it was given.
    const time = tidy(h.time);
    const noTime = !time || PART_OF_TODAY.test(time) || time === 'on time';
    const onTime = noTime && /\bon time\b/.test(clause) && Date.parse(d.at) <= now;
    const back = BACK.test(tidy(`${h.slot} ${h.time}`));
    const when = onTime
      ? { at: Date.parse(d.at) }
      : back && noTime
        ? { ask: '' }
        : time && !noTime
          ? whenSaid(h.time, text, zone, now)
          : h.slot.trim() || time
            ? { at: now }
            : whenSaid(
                '',
                clause.replace(/\b(this (morning|afternoon|evening)|tonight)\b/g, ' '),
                zone,
                now,
              );
    let askWhen: string | null = null;
    if ('ask' in when) askWhen = 'When was it given?';
    else if (when.at !== now) askWhen = givenAtProblem(d, careDate(d.at, zone), when.at, zone, now);
    if (askWhen || 'ask' in when)
      return { ...withTime(draft, null, now), askWhen: askWhen ?? 'When was it given?' };
    return withTime(draft, new Date(when.at).toISOString(), now);
  };
  const markDraft = (d: Dose, h: HeardDose, clause: string, unsure = false): DoseDraft => {
    if (h.action === 'given') return giveDraft(d, h, clause, unsure);
    const undo = h.action === 'undo';
    return {
      action: h.action,
      itemId: d.itemId,
      name: d.name,
      doseText: d.doseText,
      at: d.at,
      takenAt: null,
      ...(undo ? { recordId: d.record!.id } : {}),
      check:
        undo && undoAsks(d.record!, w.meId, now)
          ? `${d.record!.by} marked it ${d.record!.status} at ${clock(d.record!.givenAt ?? d.record!.at)}.`
          : null,
    };
  };
  const add = (d: DoseDraft) => {
    const key = (x: DoseDraft) =>
      JSON.stringify([x.itemId, x.at, x.choices?.map((c) => [c.itemId, c.at])]);
    const twin = doses.findIndex((x) => key(x) === key(d));
    if (twin < 0) doses.push(d);
    else if (doses[twin]!.action !== d.action) {
      // Said both ways: neither is believed.
      doses.splice(twin, 1);
      notSaved.push(`${d.name}. Say it again.`);
    }
  };
  const given = (d: Dose) => {
    const r = d.record!;
    const what = `${label(d)}: ${r.status} by ${r.by} at ${clock(r.givenAt ?? r.at)}`;
    if (!already.includes(what)) already.push(what);
  };

  for (const h of heard) {
    const say = [h.item, h.slot, h.time].filter((x) => x.trim()).join(' ') || text;
    // Which day: yesterday's list only when they said so.
    const back = BACK.test(tidy(`${h.slot} ${h.time}`));
    const day = back ? all.filter((d) => careDate(d.at, zone) === addDays(today, -1)) : near;
    const slot = atSlot(h.slot.replace(/last night/i, 'night'));
    const inSlot = (ds: Dose[]) => (slot ? ds.filter((d) => slot(d.hhmm)) : ds);

    // ---- Who is meant ----
    let who: Named[] = [];
    let group = false;
    /** The model named it, the person said only "medicines": it stands in for the group. */
    let implied = false;
    /** One of several, and nobody said which: always asked. */
    let vague = false;
    let hit = matchItem(h.item, items);
    let pick = false;
    if (hit && !isInsulin(hit)) {
      // "Vitamin D" read as "Vitamin B12": the one said in full wins; if none was, they are asked.
      const said = new Set(plain(text).split(' '));
      const full = (i: Named) =>
        plain(i.name)
          .split(' ')
          .filter((x) => !COMMON.test(x))
          .every((x) => said.has(x));
      const alike = items.filter((i) => i.itemId !== hit!.itemId && wasNamed(i, text));
      const shared = alike.filter((i) =>
        plain(i.name)
          .split(' ')
          .some((x) => x.length > 2 && !COMMON.test(x) && plain(hit!.name).split(' ').includes(x)),
      );
      if (shared.length && !full(hit)) {
        const exact = shared.filter(full);
        if (exact.length === 1) hit = exact[0]!;
        else pick = true;
      }
    }
    const bare = plain(h.item);
    const same = hit && plain(hit.name) === bare && wasNamed(hit, text);
    if (!same && GROUP.test(bare)) {
      // The model may write "pills" for "one pill": the person has to have said several.
      group = GROUP.test(plain(text));
      vague = !group;
    } else if (!same && ONE.test(bare) && !(hit && wasNamed(hit, text))) vague = true;
    else if (pick) {
      const word = plain(hit!.name).split(' ');
      who = items.filter(
        (i) =>
          wasNamed(i, text) &&
          plain(i.name)
            .split(' ')
            .some((x) => x.length > 2 && !COMMON.test(x) && word.includes(x)),
      );
    } else if (hit && wasNamed(hit, text)) who = [hit];
    else if ((hit && isInsulin(hit)) || (!hit && INSULIN.test(bare))) {
      // FR-1740: "insulin" is any insulin item; the model may not pick one of them.
      if (INSULIN.test(plain(text))) who = items.filter(isInsulin);
    } else if (hit) {
      who = isHighAlert(hit) ? [] : [hit];
      implied = GROUP.test(plain(text));
    } else who = bare ? items.filter((i) => ` ${plain(i.name)} `.includes(` ${bare} `)) : [];
    if (vague) who = items.filter((i) => i.kind === 'medicine' && !isInsulin(i));
    const itemOf = (d: { itemId: string }) => names.get(d.itemId)!;
    const named = (i: Named, t: string) =>
      wasNamed(i, t) || (isInsulin(i) && INSULIN.test(plain(t)));
    // "All of them except metformin", "He refused the aspirin": not part of the group.
    const excepted = (i: Named) =>
      // "but metformin was given" is not an exception; "but metformin" is.
      [...text.toLowerCase().matchAll(EXCEPT)].some(
        (m) =>
          named(i, m[2]!) &&
          (m[1] !== 'but' ||
            !VERB.test(m[2]!) ||
            /\b(all|everything|medicines|medications|meds|pills|tablets) $/.test(
              text.toLowerCase().slice(0, m.index),
            )),
      );
    const left = (i: Named) =>
      excepted(i) ||
      parts.some((p) => named(i, p) && (NOT.test(p) || SKIP.test(p) || PLAN.test(p)));
    /** "Medicines given, metformin is pending": named by itself, and not as given. */
    const apart = (i: Named) => parts.some((p) => named(i, p) && !GROUP.test(p) && !GIVEN.test(p));
    /** It has its own card from this same note. */
    const beside = (i: Named) =>
      heard.some(
        (x) =>
          x !== h &&
          !GROUP.test(plain(x.item)) &&
          (matchItem(x.item, items)?.itemId === i.itemId ||
            (isInsulin(i) && INSULIN.test(plain(x.item)))),
      );
    if (
      h.action === 'given' &&
      who.length === 1 &&
      (excepted(who[0]!) || (implied && (left(who[0]!) || apart(who[0]!))))
    ) {
      notSaved.push(say);
      continue;
    }
    // FR-1741: only giving can be said for a group.
    if ((!who.length && !group) || (group && h.action !== 'given')) {
      notSaved.push(say);
      continue;
    }

    // ---- Was it really said to be done? FR-1745 ----
    const isAbout = (p: string) =>
      group || implied || vague ? MEDS.test(p) || GROUP.test(p) : who.some((i) => named(i, p));
    const others = (p: string) =>
      items.some((i) => named(i, p) && !who.some((x) => x.itemId === i.itemId));
    let clause: string | null = null;
    let seen = false;
    for (const p of parts) {
      const about = isAbout(p);
      seen ||= about;
      const it = !about && seen && !others(p);
      const back = it && BACK_NOT.test(p) && NOT.test(p);
      if (h.action === 'skipped') {
        if (about && SKIP.test(p) && !PLAN.test(p) && !NOT_SO.test(p)) clause = p;
      } else if (h.action === 'given' && it && BACK_YES.test(p) && !NOT.test(p) && !PLAN.test(p))
        clause = p;
      else if (h.action === 'given' && about && !NOT.test(p) && !PLAN.test(p) && !SKIP.test(p))
        clause = p;
      // Taken back later in the same note.
      else if (h.action === 'given' && (about || back) && (NOT.test(p) || SKIP.test(p)))
        clause = null;
    }
    const whole = text.toLowerCase();
    if (!seen && !PLAN.test(whole)) {
      // The name was heard oddly, so no part can be tied to it: the whole note has to agree.
      if (h.action === 'given' && !NOT.test(whole) && !SKIP.test(whole)) clause = whole;
      if (h.action === 'skipped' && SKIP.test(whole) && !NOT_SO.test(whole)) clause = whole;
    }
    if (h.action === 'undo') clause = NOT_SO.test(whole) ? null : whole;
    if (clause === null) {
      notSaved.push(say);
      continue;
    }

    const note = text.toLowerCase().replace(FINE, ' ');
    // "Everything is fine", "he ate everything": not about medicines at all.
    const sentence = whole.split(/[.;!?]/).find((x) => GROUP.test(x)) ?? whole;
    if (group && !GIVEN.test(sentence) && !MEDS.test(sentence)) {
      notSaved.push(say);
      continue;
    }
    let unsure = false;
    if (h.action === 'given' && !group && !implied)
      unsure =
        !(GIVEN.test(clause) || BACK_YES.test(note)) ||
        parts.some(
          (p) =>
            QUESTION.test(p) ||
            // Doubt about something else that was measured or named is not about this.
            ((isAbout(p) || !others(p)) && DOUBT.test(p)) ||
            (isAbout(p) && NOT.test(p)),
        );
    if (group || implied) {
      const known = new Set(
        items
          .filter((i) => named(i, text) && (!isHighAlert(i) || isInsulin(i)))
          .flatMap((i) => plain(i.name).split(' ')),
      );
      let from = false;
      unsure = parts.some((p) => {
        from ||= isAbout(p);
        // The group's own words, and any exception that follows.
        if (!isAbout(p) && !(from && (NOT.test(p) || SKIP.test(p) || p.search(EXCEPT) >= 0)))
          return false;
        if (QUESTION.test(p)) return true;
        const rest = p.replace(
          /\b(at )?\d{1,2}([:.]\d\d)? ?(am|pm|a\.m\.|p\.m\.|o['’]?clock)/g,
          ' ',
        );
        return plain(rest)
          .split(' ')
          .some((x) => x && !PLAIN_WORDS.has(x) && !known.has(x));
      });
    }

    if (group) {
      const due = inSlot(day).filter((d) => Date.parse(d.at) - now < EARLY_CONFIRM_MIN * 60_000);
      const wants = (d: Dose) => d.kind !== 'custom' || !MEDS.test(clause);
      const open = due.filter(isOpen);
      for (const d of open)
        if (!wants(d) || beside(itemOf(d))) continue;
        else if (canGiveAll(d) && !left(itemOf(d)) && !apart(itemOf(d)))
          add(markDraft(d, h, clause, unsure));
        else notSaved.push(`${label(d)}. Mark by name.`);
      if (!open.length) {
        if (due.length) due.filter((d) => d.record).forEach(given);
        else notSaved.push(say);
      }
      continue;
    }

    // ---- As needed (013) ----
    const prn = !vague && w.prn.find((p) => who.some((i) => i.itemId === p.itemId));
    if (prn && who.length === 1) {
      if (h.action !== 'given') {
        notSaved.push(say);
        continue;
      }
      const when = whenSaid(h.time, h.time.trim() ? text : clause, zone, now);
      add({
        action: 'given',
        itemId: prn.itemId,
        name: prn.name,
        doseText: prn.doseText,
        at: null,
        takenAt: 'at' in when ? new Date(when.at).toISOString() : null,
        check: unsure ? SURE : null,
        ...(unsure ? { why: SURE } : {}),
        ...('ask' in when ? { askWhen: when.ask } : {}),
      });
      continue;
    }

    // ---- Which dose ----
    const list = day.filter((d) => who.some((i) => i.itemId === d.itemId));
    const slotted = inSlot(list);
    const pool = slotted.length ? slotted : list;
    const missed = Boolean(slot) && !slotted.length;
    let fit: Dose[];
    if (h.action === 'undo') {
      const marked = pool.filter((d) => d.record);
      const last = Math.max(...marked.map((d) => Date.parse(d.record!.at)));
      fit = slot ? marked : marked.filter((d) => Date.parse(d.record!.at) === last);
    } else {
      const open = pool.filter(isOpen);
      const ready = open.filter((d) => Date.parse(d.at) - now < EARLY_CONFIRM_MIN * 60_000);
      const done = pool.filter((d) => d.record);
      const when = h.time.trim() ? whenSaid(h.time, text, zone, now) : null;
      if (implied) fit = ready.filter(canGiveAll);
      else if (when && 'at' in when && when.at < now - EARLY_CONFIRM_MIN * 60_000 && !slot) {
        // "I gave it at 8": the dose nearest that time, marked or not.
        const away = (d: Dose) => Math.abs(Date.parse(d.at) - when.at);
        const least = Math.min(...pool.map(away));
        fit = pool.filter((d) => away(d) === least);
        if (fit.some(isOpen)) fit = fit.filter(isOpen);
      } else if (ready.length) fit = ready;
      else {
        const next = Math.min(...open.map((d) => Date.parse(d.at)));
        // Given today already, and the next is not near: they are telling us about that one.
        const again = done.length > 0 && !slot && next - now > LATE_CONFIRM_MIN * 60_000;
        fit =
          again || !open.length ? done.slice(-1) : open.filter((d) => Date.parse(d.at) === next);
      }
    }
    if (h.action !== 'undo' && fit.length && fit.every((d) => !isOpen(d))) {
      fit.filter((d) => d.record).forEach(given);
      continue;
    }
    if (!fit.length) {
      notSaved.push(say);
      continue;
    }
    const cards = fit.map((d) => markDraft(d, h, clause, unsure));
    if (cards.length === 1 && !missed && !vague && !pick) add(cards[0]!);
    else add({ ...cards[0]!, at: null, takenAt: null, check: null, choices: cards });
  }
  for (const d of doses.splice(MAX_DOSES)) notSaved.push(doseLabel(d, zone, now));
  return { doses, already, notSaved };
}

/**
 * FR-1742: the card with this given time, asking again whenever it is early (a picked time too).
 * As-needed medicines are checked by the server, which knows the other doses.
 */
export function withTime(d: DoseDraft, takenAt: string | null, now: number): DoseDraft {
  const next: DoseDraft = { ...d, askWhen: undefined, takenAt, confirmed: undefined };
  const warn = d.why ? [d.why] : [];
  const early = d.at && markTiming(Date.parse(d.at), takenAt ? Date.parse(takenAt) : now);
  if (d.at && early && early.kind === 'early')
    warn.push(
      takenAt && now - Date.parse(takenAt) >= 60_000
        ? `That is ${durationText(early.minutes)} before its time.`
        : `Not due for ${durationText(early.minutes)}.`,
    );
  if (warn.length && d.last) warn.push(d.last);
  next.check = warn.length ? warn.join(' ') : null;
  return next;
}

/** Every amount in units: "10 units", "ten units". */
function unitsSaid(text: string): number[] {
  const all = [...text.toLowerCase().matchAll(/((?:[\w.-]+ ){0,3}[\w.-]+?) ?units?\b/g)].flatMap(
    (m) => numbersIn(m[1]!).slice(-1),
  );
  return [...new Set(all)];
}

/** The units said for this one; when none is tied to its name, every amount said counts. */
function unitsFor(d: Dose, text: string): number[] {
  const bits = text.toLowerCase().split(/[;!?,]|\.(?!\d)|\band\b/);
  const own = bits.filter((b) => wasNamed(d, b)).flatMap(unitsSaid);
  return own.length ? [...new Set(own)] : isInsulin(d) ? unitsSaid(text) : [];
}

export const doseLabel = (d: DoseDraft, zone: string, now: number): string => {
  if (!d.at) return d.name;
  const l = utcToLocal(d.at, zone);
  return `${d.name} ${formatHHMM(l.hhmm)}${l.date === careDate(now, zone) ? '' : ' yesterday'}`;
};

/** FR-1748: only doses given, with at most one question between them: one confirmation. */
export const oneConfirm = (doses: readonly DoseDraft[]): boolean =>
  doses.length > 0 &&
  doses.every((d) => d.action === 'given' && !d.choices && (!d.check || doses.length === 1));

export const doseProblem = (d: DoseDraft): string | null =>
  d.choices
    ? 'Pick one.'
    : d.check
      ? 'Check this first.'
      : d.action === 'given' && !d.takenAt
        ? 'When was it given?'
        : null;

/** FR-1746: the open check a spoken reading also ticks. Each check is used once. */
export function tickChecks(drafts: Draft[], doses: readonly Dose[], zone: string): void {
  const used = new Set<string>();
  for (const r of drafts) {
    if (!r.takenAt || r.kind === 'urine') continue;
    const at = Date.parse(r.takenAt);
    const fit = doses
      .filter(
        (d) =>
          isOpen(d) &&
          !d.alsoGiven &&
          (r.kind === 'bp' ? d.kind === 'bp' : d.kind === 'custom' && d.itemId === r.itemId) &&
          careDate(d.at, zone) === careDate(at, zone) &&
          Date.parse(d.at) - at <= EARLY_CONFIRM_MIN * 60_000 &&
          !used.has(`${d.itemId}|${d.at}`),
      )
      .at(-1);
    if (!fit) continue;
    used.add(`${fit.itemId}|${fit.at}`);
    r.dose = { itemId: fit.itemId, at: fit.at, name: fit.name, hhmm: fit.hhmm };
  }
}
