import { describe, expect, it, vi } from 'vitest';
import { api } from '../../src/web/api';
import {
  draftProblem,
  draftTitle,
  draftUnusual,
  matchItem,
  numbersIn,
  toDrafts,
  unitIn,
  whenSaid,
  type HeardReading,
  type SpeechItem,
} from '../../src/shared/speech';
import { utcToLocal } from '../../src/shared/tz';

const ZONE = 'Asia/Karachi';
const NOW = Date.parse('2026-12-24T09:30:00Z'); // 2:30 PM in Karachi
const ITEMS: SpeechItem[] = [
  { itemId: 'sugar', name: 'Blood sugar', unit: 'mg/dL', range: [20, 600] },
  { itemId: 'weight', name: 'Weight', unit: 'kg' },
  { itemId: 'walk', name: 'Walk', unit: null },
];
const heard = (r: Partial<HeardReading> & Pick<HeardReading, 'kind'>): HeardReading => ({
  item: '',
  amount: '',
  unit: '',
  top: '',
  bottom: '',
  pulse: '',
  time: '',
  ...r,
});
const read = (text: string, ...rs: (Partial<HeardReading> & Pick<HeardReading, 'kind'>)[]) =>
  toDrafts(text, { readings: rs.map(heard), notSaved: [] }, ITEMS, ZONE, NOW);
const clock = (time: string, text = time) => {
  const r = whenSaid(time, text, ZONE, NOW);
  if ('ask' in r) return 'asks';
  const l = utcToLocal(new Date(r.at).toISOString(), ZONE);
  return `${l.date.slice(8)} ${l.hhmm}`;
};

describe('017 FR-1722: numbers as people say them', () => {
  it.each([
    ['100 ml', [100]],
    ['1,200 ml and 98.6', [1200, 98.6]],
    ['one thirty over eighty five', [130, 85]],
    ['one twenty two', [122]],
    ['two hundred and fifty', [250]],
    ['one hundred and ten over sixty', [110, 60]],
    ['twelve hundred', [1200]],
    ['one thousand two hundred', [1200]],
    ['a hundred', [100]],
    ['fifteen', [15]],
    ['fifty', [50]],
    ['one hundred point four', [100.4]],
    ['one and a half litres', [1.5]],
    ['1 and 1/2 liters', [1.5]],
    ['1½ liters', [1.5]],
    ['1/2 a liter', [0.5]],
    ['blood pressure 121/2', [121, 2]],
    ['blood pressure 120/80', [120, 80]],
    ['half a litre', [0.5]],
    ['130/85', [130, 85]],
    ['a walk with someone', []],
  ])('FR-1722: "%s"', (text, want) => expect(numbersIn(text)).toEqual(want));

  it('FR-1722: a number the person did not say is left empty and asked for', () => {
    const { drafts } = read('urine two hundred ml', { kind: 'urine', amount: '250', unit: 'ml' });
    expect(drafts[0]).toMatchObject({ volumeMl: null, ask: ['Type the amount in mL.'] });
  });

  it('FR-1722: "for 100" may have been "four hundred", so it is left empty', () => {
    const r = read('Urine for 100 ml', { kind: 'urine', amount: '100', unit: 'ml' });
    expect(r.drafts[0]!.volumeMl).toBeNull();
  });
});

describe('017 FR-1722: units', () => {
  it.each([
    ['ml', 'ml'],
    ['200cc', 'ml'],
    ['litres', 'l'],
    ['half a litre', 'l'],
    ['mg/dL', 'mg/dl'],
    ['mmol/L', 'mmol/l'],
    ['pounds', 'lb'],
    ['kilos', 'kg'],
    ['spoons', null],
  ])('FR-1722: "%s"', (text, want) => expect(unitIn(text)).toBe(want));

  it.each([
    ['Half a litre of urine', { amount: 'half', unit: 'litre' }, 500],
    ['1 and 1/2 liters of urine', { amount: '1 and 1/2', unit: 'liters' }, 1500],
    ['Half a litre of urine', { amount: 'half a litre' }, 500],
    ['1.5 liters of urine', { amount: '1.5', unit: 'liters' }, 1500],
    ['200 cc of urine', { amount: '200', unit: 'cc' }, 200],
    ['350 of urine', { amount: '350' }, 350],
    // The model changed litres to mL: a thousand times wrong, so nothing is filled in.
    ['2 litres of urine', { amount: '2', unit: 'ml' }, null],
    ['two cups of urine', { amount: 'two', unit: 'cups' }, null],
  ])('FR-1722: "%s"', (text, h, want) =>
    expect(read(text, { kind: 'urine', ...h }).drafts[0]!.volumeMl).toBe(want),
  );

  it('FR-1724: an item in another unit is never converted; the person types it', () => {
    const d = read('He weighs 160 pounds', {
      kind: 'other',
      item: 'Weight',
      amount: '160',
      unit: 'pounds',
    }).drafts[0]!;
    expect(d).toMatchObject({ value: null, ask: ['Heard “160 pounds”. Type the number in kg.'] });
  });
});

describe('017 FR-1725: times, on Dad’s clock', () => {
  it.each([
    ['', '24 14:30'],
    ['just now', '24 14:30'],
    ['at 8 this morning', '24 08:00'],
    ['at 8', '24 08:00'],
    ['at 1:15', '24 13:15'],
    ['eight thirty', '24 08:30'],
    ['8 a.m.', '24 08:00'],
    ['half past nine', '24 09:30'],
    ['quarter to nine', '24 08:45'],
    ['at noon', '24 12:00'],
    ['an hour ago', '24 13:30'],
    ['half an hour ago', '24 14:00'],
    ['two hours ago', '24 12:30'],
    ['yesterday at 9 pm', '23 21:00'],
    ['last night at 10', '23 22:00'],
    // Not clear enough, or not possible: the person picks.
    ['this morning', 'asks'],
    ['yesterday at 9', 'asks'],
    ['last night at 2', 'asks'],
    ['at 6 pm', 'asks'],
    ['on Monday at 8', 'asks'],
    ['at midnight', 'asks'],
  ])('FR-1725: "%s" is %s', (time, want) => expect(clock(time)).toBe(want));

  it('FR-1725: a time the model left out is asked for, not taken as now', () => {
    expect(clock('', 'urine 200 ml yesterday')).toBe('asks');
    expect(clock('', 'urine 200 ml at 8')).toBe('asks');
  });
  it('FR-1725: a time nobody said is not used', () => {
    expect(clock('at 9 am', 'urine 200 ml at 7 am')).toBe('asks');
  });
});

describe('017 FR-1720 to FR-1727: cards to check', () => {
  it('FR-1720: the owner’s sentence gives two cards', () => {
    const { drafts } = read(
      'Today I collected 100 ml of urine, and today the higher blood pressure was 100, lower blood pressure was 70',
      { kind: 'urine', amount: '100', unit: 'ml', time: 'today' },
      { kind: 'bp', top: '100', bottom: '70', time: 'today' },
    );
    expect(drafts.map(draftTitle)).toEqual(['Urine 100 mL', 'Blood pressure 100/70']);
    expect(drafts.map(draftProblem)).toEqual([null, null]);
  });

  it('FR-1723: "85 over 130" is refused, and never swapped even if the model swaps it', () => {
    const d = read('Pressure was 85 over 130', { kind: 'bp', top: '130', bottom: '85' }).drafts[0]!;
    expect([d.systolic, d.diastolic]).toEqual([85, 130]);
    expect(draftProblem(d)).toBe('The top number should be higher than the bottom one.');
  });

  it('FR-1724: one blood pressure number leaves the other to type', () => {
    const d = read('Pressure is 120', { kind: 'bp', top: '120' }).drafts[0]!;
    expect(d).toMatchObject({ systolic: 120, diastolic: null, ask: ['Type the bottom number.'] });
    expect(draftProblem(d)).not.toBeNull();
  });

  it('FR-1723: a number outside the limits cannot be saved', () => {
    const d = read('urine 9000 ml', { kind: 'urine', amount: '9000', unit: 'ml' }).drafts[0]!;
    expect(draftProblem(d)).toBe('Amount in mL: whole numbers, 1 to 2,000.');
  });

  it('FR-1732: a number far from usual is allowed and marked', () => {
    const d = read('urine 1500 ml', { kind: 'urine', amount: '1500', unit: 'ml' }).drafts[0]!;
    expect([draftProblem(d), draftUnusual(d)]).toEqual([null, true]);
  });

  it('FR-1726: "has not passed urine" makes no card', () => {
    expect(read('He has not passed urine', { kind: 'urine' }).drafts).toEqual([]);
    expect(read('I need to check his pressure', { kind: 'bp' }).drafts).toEqual([]);
  });

  it('FR-1727: an item that is not on the chart is listed, not saved', () => {
    const r = read('Ketones 2', { kind: 'other', item: 'Ketones', amount: '2' });
    expect(r).toEqual({ drafts: [], notSaved: ['Ketones 2'] });
  });

  it('FR-1720: an item is matched by its name; two that fit match neither', () => {
    expect(matchItem('blood sugar', ITEMS)?.itemId).toBe('sugar');
    expect(matchItem('sugar', ITEMS)?.itemId).toBe('sugar');
    expect(matchItem('sugar', [{ name: 'Sugar AM' }, { name: 'Sugar PM' }])).toBeNull();
    expect(matchItem('', ITEMS)).toBeNull();
  });

  it('FR-1720: at most 10 cards; the rest are listed', () => {
    const rs = Array.from({ length: 12 }, (_, i) => ({
      kind: 'urine' as const,
      amount: String(100 + i),
      unit: 'ml',
    }));
    const r = read(rs.map((x) => `${x.amount} ml`).join(', '), ...rs);
    expect(r.drafts).toHaveLength(10);
    expect(r.notSaved).toEqual(['Urine 110 mL', 'Urine 111 mL']);
  });
});

it('FR-1715: the phone waits longer for a recording than for other saves', async () => {
  vi.useFakeTimers();
  let stopped = false;
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
    init.signal!.addEventListener('abort', () => (stopped = true));
    return new Promise(() => {});
  });
  void api('POST', '/api/speech/read', {}).catch(() => {});
  await vi.advanceTimersByTimeAsync(40_000);
  expect(stopped).toBe(false);
  await vi.advanceTimersByTimeAsync(6_000);
  expect(stopped).toBe(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
