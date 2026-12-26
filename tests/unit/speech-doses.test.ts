import { describe, expect, it } from 'vitest';
import type { HeardDose } from '../../src/shared/speech';
import {
  doseProblem,
  oneConfirm,
  tickChecks,
  toDoses,
  withTime,
  type DoseDraft,
  type DoseWorld,
} from '../../src/shared/speechDoses';
import { doseState, type Dose, type DoseRecord } from '../../src/shared/today';
import { formatHHMM, localToUtc, utcToLocal } from '../../src/shared/tz';

const ZONE = 'Asia/Karachi';
const DAY = '2026-12-24';
const at = (hhmm: string, day = DAY) => localToUtc(day, hhmm, ZONE);
const NOW = at('08:10');

const dose = (
  name: string,
  hhmm: string,
  more: Partial<Dose> & { day?: string; now?: number } = {},
): Dose => {
  const { day = DAY, now = NOW, ...rest } = more;
  const t = at(hhmm, day);
  return {
    itemId: name,
    kind: 'medicine',
    name,
    doseText: null,
    usualBy: null,
    hhmm,
    at: new Date(t).toISOString(),
    state: doseState(t, rest.record ?? null, now),
    record: null,
    ...rest,
  };
};
const by = (who: string, hhmm: string, status: 'given' | 'skipped' = 'given'): DoseRecord => ({
  id: `rec-${hhmm}`,
  status,
  by: who,
  byId: who,
  at: new Date(at(hhmm)).toISOString(),
  givenAt: new Date(at(hhmm)).toISOString(),
  reason: null,
});
const lantus = (hhmm: string, more: Parameters<typeof dose>[2] = {}) =>
  dose('Lantus', hhmm, { kind: 'insulin', doseText: '10 units', ...more });
const world = (today: Dose[], more: Partial<DoseWorld> = {}): DoseWorld => ({
  today,
  yesterday: [],
  prn: [],
  zone: ZONE,
  now: NOW,
  meId: 'Saad',
  ...more,
});
const h = (item: string, more: Partial<HeardDose> = {}): HeardDose => ({
  item,
  action: 'given',
  slot: '',
  time: '',
  ...more,
});
const clock = (iso: string | null) => (iso ? formatHHMM(utcToLocal(iso, ZONE).hhmm) : null);
const show = (d: DoseDraft) => `${d.action} ${d.name} ${clock(d.at)} at ${clock(d.takenAt)}`;
const run = (text: string, heard: HeardDose[], w: DoseWorld) => {
  const r = toDoses(text, heard, w);
  return { ...r, shown: r.doses.map(show) };
};

describe('017 FR-1740: which dose was meant', () => {
  const w = world([
    lantus('08:00'),
    dose('Metformin 500', '08:00'),
    dose('Metformin 500', '20:00'),
  ]);
  it.each([
    'Insulin was given',
    'Insulin was provided.',
    'I applied the insulin',
    'Okay, so insulin given and urine 200 ml',
  ])('FR-1740: "%s" is the insulin due now', (text) => {
    const r = run(text, [h('insulin')], w);
    expect(r.shown).toEqual(['given Lantus 8:00 AM at 8:10 AM']);
    expect(doseProblem(r.doses[0]!)).toBeNull();
  });

  it('FR-1740: the dose due now, not the evening one; a named time picks that dose', () => {
    expect(run('He took his metformin', [h('Metformin 500')], w).shown).toEqual([
      'given Metformin 500 8:00 AM at 8:10 AM',
    ]);
    const late = world([dose('Metformin', '08:00'), dose('Metformin', '20:00')], {
      now: at('20:05'),
    });
    expect(
      run(
        "I gave the 8 o'clock evening metformin",
        [h('Metformin', { slot: "8 o'clock evening" })],
        late,
      ).shown,
    ).toEqual(['given Metformin 8:00 PM at 8:05 PM']);
  });

  it('FR-1740: two that fit are listed, and nothing is ready to save', () => {
    const two = world([lantus('08:00'), dose('Humalog', '08:00', { kind: 'insulin' })]);
    // Even when the model picks one by itself: the person only said "insulin".
    for (const item of ['insulin', 'Humalog']) {
      const r = run('Insulin was given', [h(item)], two);
      expect(r.doses).toHaveLength(1);
      expect(r.doses[0]!.choices!.map((c) => c.name)).toEqual(['Lantus', 'Humalog']);
      expect(doseProblem(r.doses[0]!)).toBe('Pick one.');
    }
    expect(run('Humalog was given', [h('Humalog')], two).shown).toEqual([
      'given Humalog 8:00 AM at 8:10 AM',
    ]);
  });

  it('FR-1740: a time no dose has is asked, not guessed', () => {
    const r = run('the 3 pm metformin was given', [h('Metformin 500', { slot: '3 pm' })], w);
    expect(r.doses[0]!.choices).toHaveLength(1);
  });

  it('FR-1740: yesterday means yesterday', () => {
    const y = world([lantus('21:00')], { yesterday: [lantus('21:00', { day: '2026-12-23' })] });
    const r = run(
      'I gave insulin yesterday at 9 pm',
      [h('insulin', { time: 'yesterday at 9 pm' })],
      y,
    );
    expect(r.doses[0]).toMatchObject({
      at: '2026-12-23T16:00:00.000Z',
      takenAt: '2026-12-23T16:00:00.000Z',
      check: null,
    });
  });

  it('FR-1740: a name that is not on the chart is not saved', () => {
    const r = run('He took his ibuprofen', [h('ibuprofen')], w);
    expect([r.doses, r.notSaved]).toEqual([[], ['ibuprofen']]);
  });
});

describe('017 FR-1741: a group never brings insulin', () => {
  const w = world([
    lantus('08:00'),
    dose('Metformin', '08:00'),
    dose('Aspirin', '08:00'),
    dose('Statin', '21:00'),
  ]);
  it('FR-1741: "morning medicines are done"', () => {
    const r = run('Morning medicines are done', [h('medicines', { slot: 'Morning' })], w);
    expect(r.shown).toEqual([
      'given Metformin 8:00 AM at 8:10 AM',
      'given Aspirin 8:00 AM at 8:10 AM',
    ]);
    expect(r.notSaved).toEqual(['Lantus 8:00 AM. Mark by name.']);
  });
  it('FR-1741: "pills" does not tick an exercise; "everything" does', () => {
    const more = world([dose('Metformin', '08:00'), dose('Walk', '08:00', { kind: 'custom' })]);
    const names = (t: string, item: string) => run(t, [h(item)], more).doses.map((d) => d.name);
    expect(names('He took all his pills', 'pills')).toEqual(['Metformin']);
    expect(names('Everything is done', 'everything')).toEqual(['Metformin', 'Walk']);
  });
  it('FR-1741: even when the model lists insulin itself', () => {
    const r = run('He had all his medicines', [h('Metformin'), h('Aspirin'), h('Lantus')], w);
    expect(r.doses.map((d) => d.name)).toEqual(['Metformin', 'Aspirin']);
  });
  it('FR-1741: insulin named beside the group has its own card', () => {
    const r = run('Medicines and insulin were given', [h('medicines'), h('insulin')], w);
    expect(r.doses.map((d) => d.name)).toEqual(['Metformin', 'Aspirin', 'Lantus']);
    expect(r.notSaved).toEqual([]);
  });
  it('FR-1744: a group is never skipped or undone', () => {
    const r = run('Undo all the medicines', [h('all', { action: 'undo' })], w);
    expect(r.doses).toEqual([]);
  });
});

describe('017 FR-1742: asks what a tap asks', () => {
  it('FR-1742: early, with the last dose of insulin', () => {
    const w = world([lantus('10:10')], {
      yesterday: [lantus('10:10', { day: '2026-12-23', record: by('Ayesha', '07:00') })],
    });
    const d = run('Insulin given', [h('insulin')], w).doses[0]!;
    expect(d.check).toBe('Not due for 2 hours. Last given by Ayesha at 7:00 AM.');
    expect(doseProblem(d)).toBe('Check this first.');
  });
  it('FR-1742: an hour late is now without a question, unless they said a time', () => {
    const w = world([lantus('07:00')]);
    const d = run('Insulin given', [h('insulin')], w).doses[0]!;
    expect([clock(d.takenAt), d.askWhen, doseProblem(d)]).toEqual(['8:10 AM', undefined, null]);
    expect(run('I just gave insulin now', [h('insulin', { time: 'now' })], w).shown).toEqual([
      'given Lantus 7:00 AM at 8:10 AM',
    ]);
    expect(run('Insulin given at 7:05', [h('insulin', { time: 'at 7:05' })], w).shown).toEqual([
      'given Lantus 7:00 AM at 7:05 AM',
    ]);
  });
  it.each([
    ['Morning medicines were given', { slot: 'morning' }],
    ['Morning medicines were given to him', { slot: 'morning' }],
    ['Medicines were given this morning', { time: 'this morning' }],
    ['Medicines were given this morning', {}],
  ])('FR-1742, FR-1748: "%s" is every one, now, in one confirmation', (text, more) => {
    const w = world([dose('Metformin', '06:30'), dose('Aspirin', '07:00')]);
    const r = run(text, [h('medicines', more)], w);
    expect(r.shown).toEqual([
      'given Metformin 6:30 AM at 8:10 AM',
      'given Aspirin 7:00 AM at 8:10 AM',
    ]);
    expect(r.doses.map(doseProblem)).toEqual([null, null]);
    expect(oneConfirm(r.doses)).toBe(true);
  });
  it.each([{ time: 'on time' }, {}])('FR-1742: "on time" is the dose’s own time (%o)', (more) => {
    const w = world([dose('Metformin', '06:30'), dose('Aspirin', '07:00')]);
    expect(run('Medicines were given on time', [h('medicines', more)], w).shown).toEqual([
      'given Metformin 6:30 AM at 6:30 AM',
      'given Aspirin 7:00 AM at 7:00 AM',
    ]);
  });
  it('FR-1742: yesterday, or a time that cannot be used, still asks when', () => {
    const w = world([dose('Metformin', '07:00')], {
      yesterday: [dose('Metformin', '21:00', { day: '2026-12-23' })],
    });
    const back = run('Metformin was given last night', [h('Metformin', { slot: 'last night' })], w)
      .doses[0]!;
    expect([back.takenAt, doseProblem(back)]).toEqual([null, 'When was it given?']);
    const odd = run('Metformin was given earlier', [h('Metformin', { time: 'earlier' })], w);
    expect(odd.doses[0]!.takenAt).toBeNull();
  });
  it('FR-1748: one dose may carry its question; several with one, a choice or a skip may not', () => {
    const d = run('Lantus given', [h('Lantus')], world([lantus('08:00')])).doses[0]!;
    const asked = { ...d, check: 'Not due for 2 hours.' };
    expect(oneConfirm([asked])).toBe(true);
    expect(oneConfirm([asked, d])).toBe(false);
    expect(oneConfirm([{ ...d, choices: [d] }])).toBe(false);
    expect(oneConfirm([{ ...d, action: 'skipped' }])).toBe(false);
    expect(oneConfirm([])).toBe(false);
  });
  it('FR-1742: marked then undone, and given before a time change', () => {
    const undone = { ...by('Ayesha', '08:01'), undoneBy: 'Saad', undoneAt: '' };
    expect(
      run('Lantus given', [h('Lantus')], world([lantus('08:00', { undone })])).doses[0]!.check,
    ).toContain('Ayesha marked it given at 8:01 AM, then Saad undid it.');
    const alsoGiven = { hhmm: '07:00', by: 'Ayesha', givenAt: null };
    expect(
      run('Lantus given', [h('Lantus')], world([lantus('08:00', { alsoGiven })])).doses[0]!.check,
    ).toContain('Ayesha already gave it at 7:00 AM.');
  });
  it('FR-1742: other units than the chart says', () => {
    const w = world([lantus('08:00')]);
    expect(run('Gave 20 units of insulin', [h('insulin')], w).doses[0]!.check).toContain(
      'You said 20 units. The chart says 10 units.',
    );
    expect(run('Gave ten units of insulin', [h('insulin')], w).doses[0]!.check).toBeNull();
  });
  it('FR-1742: as needed', () => {
    const w = world([], { prn: [{ itemId: 'p', name: 'Panadol', doseText: null }] });
    expect(run('I gave Panadol', [h('Panadol')], w).shown).toEqual([
      'given Panadol null at 8:10 AM',
    ]);
  });
});

describe('017 FR-1743, FR-1744, FR-1745', () => {
  const marked = world([lantus('08:00', { record: by('Ayesha', '08:02') }), lantus('21:00')]);
  it('FR-1743: already given says who and when, and does not offer the night dose', () => {
    const r = run('Insulin was given', [h('insulin')], marked);
    expect([r.doses, r.already]).toEqual([[], ['Lantus 8:00 AM: given by Ayesha at 8:02 AM']]);
  });
  it('FR-1744: undo takes off the last mark; skip closes the dose due', () => {
    const undo = run('Undo the insulin', [h('insulin', { action: 'undo' })], marked).doses[0]!;
    expect(undo).toMatchObject({
      action: 'undo',
      recordId: 'rec-08:02',
      check: 'Ayesha marked it given at 8:02 AM.',
    });
    expect(
      run(
        'He refused the metformin',
        [h('Metformin', { action: 'skipped' })],
        world([dose('Metformin', '08:00')]),
      ).shown,
    ).toEqual(['skipped Metformin 8:00 AM at null']);
  });
  it('FR-1744: nothing marked, nothing to undo', () => {
    const r = run('Undo the insulin', [h('insulin', { action: 'undo' })], world([lantus('08:00')]));
    expect([r.doses, r.notSaved]).toEqual([[], ['insulin']]);
  });
  it.each([
    'He has not taken his insulin',
    'Insulin was not given',
    "He didn't take the insulin",
    'I need to give the insulin',
    'Should I give more insulin?',
    'Remind me to give insulin',
    'I will give insulin later',
    'He took metformin but not insulin',
    'He took metformin and insulin was not given',
  ])('FR-1745: "%s" gives nothing, whatever the model says', (text) => {
    const r = run(text, [h('insulin')], world([lantus('08:00'), dose('Metformin', '08:00')]));
    expect(r.doses).toEqual([]);
  });
  it('FR-1745: one given, the other not', () => {
    const r = run(
      'He took metformin and aspirin but not insulin',
      [h('Metformin'), h('Aspirin'), h('insulin')],
      world([lantus('08:00'), dose('Metformin', '08:00'), dose('Aspirin', '08:00')]),
    );
    expect(r.doses.map((d) => d.name)).toEqual(['Metformin', 'Aspirin']);
  });
});

describe('017 FR-1746: a reading ticks its check', () => {
  const bp = (takenAt: string) =>
    ({ kind: 'bp', takenAt, ask: [] }) as unknown as Parameters<typeof tickChecks>[0][number];
  const checks = [
    dose('BP check', '08:00', { kind: 'bp' }),
    dose('BP check', '20:00', { kind: 'bp' }),
  ];
  it('FR-1746: the one due, once, and not one hours away', () => {
    const two = [bp(new Date(NOW).toISOString()), bp(new Date(NOW).toISOString())];
    tickChecks(two, checks, ZONE);
    expect(two.map((d) => d.dose?.hhmm)).toEqual(['08:00', undefined]);
    const early = [bp(new Date(at('06:00')).toISOString())];
    tickChecks(early, checks, ZONE);
    expect(early[0]!.dose).toBeUndefined();
  });
});

describe('017 safety: what a review found', () => {
  const chart = world([
    lantus('08:00'),
    dose('Metformin', '08:00'),
    dose('Aspirin', '08:00'),
    dose('Warfarin', '08:00', { highAlert: true }),
  ]);
  const got = (text: string, heard: HeardDose[], w = chart) => run(text, heard, w).shown;
  const names = (text: string, heard: HeardDose[], w = chart) =>
    run(text, heard, w).doses.map((d) => `${d.action} ${d.choices ? 'one of' : d.name}`);

  it.each([
    'All the morning medicines were given except metformin',
    'All the morning medicines were given, but not the metformin',
    'All the morning medicines were given apart from metformin',
    'The medicines were given. He refused the metformin',
  ])('FR-1741: "%s" leaves metformin out', (text) => {
    expect(names(text, [h('medicines')])).toEqual(['given Aspirin']);
    expect(names(text, [h('Metformin'), h('Aspirin')]).filter((x) => x.includes('Metf'))).toEqual(
      [],
    );
  });
  it('FR-1740: "but metformin was given" is given', () => {
    expect(names('He refused aspirin but metformin was given', [h('Metformin')])).toEqual([
      'given Metformin',
    ]);
  });
  it('FR-1741, FR-1744: one refused in the same note keeps its Skip card', () => {
    const r = [h('medicines'), h('Metformin', { action: 'skipped' })];
    expect(names('Medicines were given but he refused the metformin', r)).toEqual([
      'given Aspirin',
      'skipped Metformin',
    ]);
  });
  it('FR-1741: a high-alert item needs its own name, not an everyday word in it', () => {
    const w = world([
      dose('Morning insulin', '08:00', { kind: 'insulin' }),
      dose('Blood thinner', '08:00', { highAlert: true }),
      dose('Heart pills', '08:00', { highAlert: true }),
      dose('Metformin', '08:00'),
    ]);
    expect(got('Morning medicines are done', [h('Morning insulin')], w)).toEqual([]);
    expect(got('All medicines for blood pressure were given', [h('Blood thinner')], w)).toEqual([]);
    expect(names('The morning insulin was given', [h('Morning insulin')], w)).toEqual([
      'given Morning insulin',
    ]);
    const pills = run('The pills were given', [h('pills')], w);
    expect(pills.shown).toEqual(['given Metformin 8:00 AM at 8:10 AM']);
    expect(pills.notSaved).toContain('Heart pills 8:00 AM. Mark by name.');
  });
  it('FR-1741: "insulin" with a morning and a night one is not decided by the model', () => {
    const w = world([
      dose('Morning insulin', '08:00', { kind: 'insulin' }),
      dose('Night insulin', '08:00', { kind: 'insulin' }),
    ]);
    expect(names('Insulin was given', [h('Night insulin')], w)).toEqual(['given one of']);
  });
  it('FR-1740: one pill is asked about, never all of them', () => {
    expect(names('He took one pill', [h('pills')])).toEqual(['given one of']);
    for (const item of ['pill', 'medicine'])
      expect(names(`He took one ${item}`, [h(item)])).toEqual(['given one of']);
    expect(names('The metforman tablet was given', [h('Metformin')])).toEqual(['given Metformin']);
  });
  it.each([
    ['Insulin was given, 12 units.', '12'],
    ['I gave the insulin. 12 units.', '12'],
    ['I gave 12 units, the insulin', '12'],
  ])('FR-1742: "%s" is not what the chart says', (text, n) => {
    const d = run(text, [h('insulin')], world([lantus('08:00')])).doses[0]!;
    expect(d.check).toContain(`You said ${n} units. The chart says 10 units.`);
  });
  it('FR-1742: two insulins, each with its own units', () => {
    const w = world([
      lantus('08:00'),
      dose('Humalog', '08:00', { kind: 'insulin', doseText: '5 units' }),
    ]);
    const both = [h('Lantus'), h('Humalog')];
    const checks = (t: string) => run(t, both, w).doses.map((d) => Boolean(d.check));
    expect(checks('10 units of Lantus and 5 units of Humalog given')).toEqual([false, false]);
    expect(checks('20 units of Lantus and 5 units of Humalog given')).toEqual([true, false]);
    expect(checks('5 units of Lantus and 10 units of Humalog given')).toEqual([true, true]);
  });
  it.each([
    'The insulin, he has not taken it',
    'I gave the insulin. Sorry, I did not',
    'Insulin was given. No, insulin was not given',
    'he didnt take insulin',
    'I am about to give insulin',
    'He refused the insulin',
  ])('FR-1745: "%s" gives nothing', (text) => {
    expect(got(text, [h('insulin')])).toEqual([]);
  });
  it('FR-1744: not taken is not skipped', () => {
    const skip = [h('Metformin', { action: 'skipped' })];
    expect(got('He has not taken his metformin', skip)).toEqual([]);
    expect(names('He refused his metformin', skip)).toEqual(['skipped Metformin']);
  });
  it('FR-1742: a time picked hours early asks again, even after a yes', () => {
    const d = run('Insulin given', [h('insulin')], world([lantus('08:00')])).doses[0]!;
    const early = withTime({ ...d, check: null }, new Date(at('05:00')).toISOString(), NOW);
    expect(early.check).toBe('That is 3 hours before its time. Not given today or yesterday.');
    expect(withTime(early, new Date(at('08:00')).toISOString(), NOW).check).toBeNull();
  });
  it('FR-1741: more than fit on one screen are named, not lost', () => {
    const many = world(
      Array.from({ length: 23 }, (_, i) => dose(`Pill ${String.fromCharCode(65 + i)}x`, '08:00')),
    );
    const r = run('All medicines given', [h('all medicines')], many);
    expect([r.doses.length, r.notSaved.length]).toEqual([20, 3]);
  });

  const sureOf = (text: string, heard: HeardDose[]) =>
    run(text, heard, chart)
      .doses.filter((d) => !doseProblem(d))
      .map((d) => d.name);
  it.each([
    'Some of the medicines were given',
    'Half of the medicines are done',
    'Two pills were given',
    '2 pills were given',
    'He took one of his pills',
    'His heart pills were given',
    'He took his water pills',
    'His blood pressure medicines were given',
    'All medicines for blood pressure were given',
    'All medicines given except one',
    'All medicines given except the blood pressure one',
    'All medicines given except the metforman',
    'All medicines were given but not the blue one',
    'Most of his pills are done',
  ])('FR-1741: "%s" asks about each one', (text) => {
    for (const item of ['medicines', 'pills', 'all medicines'])
      expect(sureOf(text, [h(item)])).toEqual([]);
    expect(sureOf(text, [h('Metformin'), h('Aspirin')])).toEqual([]);
  });
  it.each([
    'All the medicines were given',
    'He took all his pills this morning',
    'Morning medicines are done.',
    'Okay, his medicines were given at 8 am',
    'The medicines were given and insulin was given',
    'Medicines given, no problems',
  ])('FR-1741: "%s" is plain, and needs no more questions', (text) => {
    // A time of day names the dose; without it, "this morning" would ask when.
    expect(sureOf(text, [h('medicines', { slot: 'morning' })])).toEqual(['Metformin', 'Aspirin']);
  });
  it('FR-1741: "everything but the metformin was given"', () => {
    for (const heard of [[h('everything')], [h('Metformin'), h('Aspirin')]])
      expect(sureOf('Everything but the metformin was given', heard)).toEqual(['Aspirin']);
  });
  it('FR-1744: "do not undo", "did not refuse"', () => {
    const marked = world([lantus('08:00', { record: by('Saad', '08:02') })]);
    expect(got('Do not undo the insulin', [h('insulin', { action: 'undo' })], marked)).toEqual([]);
    expect(got('He did not refuse metformin', [h('Metformin', { action: 'skipped' })])).toEqual([]);
  });
  it.each([
    'Insulin was given with no problem',
    'Insulin was given without any trouble',
    'Insulin was given when he woke up',
    'Insulin given. He did not like it',
    'Insulin was given but he did not eat it all',
    'I missed the morning insulin, gave it now',
    'Insulin was not given at 7. I gave it at 8',
    'He did not eat breakfast, but insulin was given',
  ])('FR-1740: "%s" is given', (text) => {
    expect(names(text, [h('insulin')])).toEqual(['given Lantus']);
  });

  it.each([
    'Medicines given, metformin is left',
    'Medicines given, metformin pending',
    'Medicines given. Metformin ran out',
    'All medicines given, only metformin remaining',
  ])('FR-1741: "%s" does not give metformin', (text) => {
    expect(sureOf(text, [h('medicines')])).not.toContain('Metformin');
    expect(sureOf(text, [h('Metformin'), h('Aspirin')])).not.toContain('Metformin');
  });
  it.each([
    'Insulin was given, but no, he refused it',
    'Insulin given. Actually he refused',
    'Insulin given. Wait, no',
    'Insulin was not given. The nurse took it away',
    'Metformin was given instead of insulin',
    'Nobody gave insulin',
    'Insulin is due now',
    'Insulin is pending',
    'Waiting to give insulin',
    'Did he take insulin',
    'Was insulin given',
    'I think insulin was given',
    'Insulin',
  ])('FR-1745: "%s" is never ready to save', (text) => {
    expect(sureOf(text, [h('insulin')])).toEqual([]);
  });
  it.each([
    'Insulin was given',
    'Insulin was provided',
    'I applied the insulin just now',
    'He got his insulin shot',
    'Insulin done, urine 200 ml, and no fever',
    'Insulin was given with no problem',
    'Blood pressure 130 over 85, insulin was given, sugar 142',
    'He refused the aspirin. Insulin was given',
  ])('FR-1740: "%s" needs no question', (text) => {
    expect(sureOf(text, [h('insulin')])).toEqual(
      /no fever/.test(text) ? [] : ['Lantus'], // a stray "no" asks: one more tap, never a wrong dose
    );
  });
  it('FR-1740: vitamin D is never vitamin B12', () => {
    const w = world([dose('Vitamin D', '08:00'), dose('Vitamin B12', '08:00')]);
    expect(names('He took his vitamin D', [h('Vitamin B12')], w)).toEqual(['given Vitamin D']);
    expect(names('He took his vitamin', [h('Vitamin B12')], w)).toEqual(['given one of']);
    expect(names('He took vitamin B12', [h('Vitamin B12')], w)).toEqual(['given Vitamin B12']);
  });

  it.each([
    'Everything this morning is done',
    'Everything is done.',
    "Everything's been given this morning",
    'All done for this morning',
  ])('FR-1741: "%s" gives the morning items, never insulin', (text) => {
    const r = run(text, [h('everything', { slot: 'morning' })], chart);
    expect(r.doses.filter((d) => !doseProblem(d)).map((d) => d.name)).toEqual([
      'Metformin',
      'Aspirin',
    ]);
    expect(r.notSaved.some((x) => x.startsWith('Lantus') && x.endsWith('Mark by name.'))).toBe(
      true,
    );
  });
  it.each([
    'Everything is fine this morning',
    'He ate everything this morning',
    'Is everything done this morning?',
    'Not everything is done this morning',
    'Everything will be done later',
  ])('FR-1741, FR-1745: "%s" ticks nothing', (text) => {
    expect(got(text, [h('everything', { slot: 'morning' })])).toEqual([]);
  });
});
