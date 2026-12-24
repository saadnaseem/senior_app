// 002 FR-139 (review of build-dec23): the pairing rule over many schedules, and the form's
// question against what the day's list then shows.
import { describe, expect, it } from 'vitest';
import { dosesOn, matchTimes, movesToday, type ItemVersion } from '../../src/shared/schedule';

const Z = 'Asia/Karachi'; // UTC+5, no DST
const DAY = '2026-12-06';
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+05:00`);
const version = (n: number, from: string, times: string[]): ItemVersion => ({
  version: n,
  name: 'Insulin',
  doseText: null,
  usualBy: null,
  unit: null,
  times,
  effectiveFrom: n === 1 ? '2026-12-01T00:00:00.000Z' : new Date(at(from)).toISOString(),
  change: n === 1 ? 'add' : 'edit',
});

/** The same "random" numbers on every run. */
function dice(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}
const hm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

describe('FR-139 which new time belongs to which old one', () => {
  const pairs = (a: string[], b: string[], marked: string[] = []) =>
    matchTimes(a, b, marked).map((m) => `${m.from}>${m.to}`);

  it('FR-139: as many of each: first to first, also when all move earlier', () => {
    expect(pairs(['08:00', '12:00'], ['11:00', '15:00'])).toEqual(['08:00>11:00', '12:00>15:00']);
    expect(pairs(['12:00', '16:00', '20:00'], ['09:00', '13:00', '17:00'])).toEqual([
      '12:00>09:00',
      '16:00>13:00',
      '20:00>17:00',
    ]);
  });

  it('FR-139: more of one than the other: the smallest total change', () => {
    expect(pairs(['08:00', '20:00'], ['21:00'])).toEqual(['20:00>21:00']);
    expect(pairs(['08:00', '20:00'], ['09:30', '14:00', '21:00'])).toEqual([
      '08:00>09:30',
      '20:00>21:00',
    ]);
  });

  it('FR-139: on a tie the dose not yet marked is the one that moves', () => {
    expect(pairs(['08:00', '20:00'], ['14:00'], ['08:00'])).toEqual(['20:00>14:00']);
    expect(pairs(['08:00', '20:00'], ['14:00'], ['20:00'])).toEqual(['08:00>14:00']);
  });

  it('FR-139: a move never passes over a time that was kept', () => {
    const vs = [version(1, '', ['08:00', '12:00']), version(2, '09:00', ['12:00', '20:00'])];
    const list = dosesOn(vs, DAY, Z, (t) => t === at('08:00'));
    expect(list.map((d) => [d.hhmm, d.movedTo?.hhmm])).toEqual([
      ['08:00', undefined],
      ['12:00', undefined],
      ['20:00', undefined],
    ]);
  });
});

describe('FR-139 over 5,000 edits', () => {
  it('FR-139: only a marked dose takes a coming time off the list, one for one, in order, as the form said', () => {
    const roll = dice(20261223);
    const some = () => {
      const n = 1 + roll(6);
      const out = new Set<string>();
      while (out.size < n) out.add(hm(15 * roll(96)));
      return [...out].sort();
    };
    let left = 0;
    let shifts = 0;
    for (let i = 0; i < 5000; i++) {
      const old = some();
      // Half the time some of the old ones are kept.
      const next = [...new Set([...some(), ...(roll(2) ? old.filter(() => roll(2) === 0) : [])])]
        .sort()
        .slice(0, 6);
      const now = hm(1 + 15 * roll(95));
      const marked = old.filter((t) => t < now && roll(2) === 0);
      const label = `${old} -> ${next} at ${now}, marked ${marked}`;
      const recorded = (t: number) => marked.some((m) => at(m) === t);
      const list = dosesOn([version(1, '', old), version(2, now, next)], DAY, Z, recorded);
      const shown = list.map((d) => d.hhmm);
      const coming = next.filter((t) => t > now);
      const missing = coming.filter((t) => !shown.includes(t));

      // Every marked dose is still there, and every coming time left out is one marked dose's.
      expect(shown, label).toEqual(expect.arrayContaining(marked));
      const movers = list.filter((d) => d.movedTo && d.movedTo.hhmm > now);
      expect(
        movers.every((d) => marked.includes(d.hhmm) && !next.includes(d.hhmm)),
        label,
      ).toBe(true);
      expect(movers.map((d) => d.movedTo!.hhmm).sort(), label).toEqual(missing);
      left += missing.length;

      // No two moves cross, nor pass over a kept time (nor do an overdue dose's).
      const moves = [
        ...list.filter((d) => d.movedTo).map((d) => [d.hhmm, d.movedTo!.hhmm]),
        ...list.filter((d) => d.movedFrom).map((d) => [d.movedFrom![0]!.hhmm, d.hhmm]),
        ...old.filter((t) => next.includes(t)).map((t) => [t, t]),
      ].sort((a, b) => (a[0]! < b[0]! ? -1 : 1));
      for (let k = 1; k < moves.length; k++)
        expect(moves[k]![1]! > moves[k - 1]![1]!, `${label}: ${moves.join(' ')}`).toBe(true);

      // As many new as old, none kept: a plain shift. The k-th new time is the k-th old dose.
      if (old.length === next.length && !old.some((t) => next.includes(t))) {
        shifts++;
        const expected = next.filter((t, k) => t > now && marked.includes(old[k]!));
        expect(missing, label).toEqual(expected);
      }

      // The form's question says exactly this.
      const open = old.filter((t) => t < now && !marked.includes(t));
      const said = movesToday(old, next, marked, at(now), Z, open);
      expect(said.moved.map((m) => m.to).sort(), label).toEqual(missing);
      expect(
        said.late.map((m) => [m.from, m.to]),
        label,
      ).toEqual(list.filter((d) => d.movedFrom).map((d) => [d.movedFrom![0]!.hhmm, d.hhmm]));
      const kept = coming.filter((t) => old.includes(t));
      expect([...kept, ...said.added, ...said.late.map((m) => m.to)].sort(), label).toEqual(
        shown.filter((t) => t > now),
      );
    }
    // The run did meet the cases it is about.
    expect(left).toBeGreaterThan(200);
    expect(shifts).toBeGreaterThan(100);
  });

  it('FR-139: with a second edit the same day, still never more left out than doses marked', () => {
    const roll = dice(7);
    const some = () =>
      [...new Set(Array.from({ length: 1 + roll(5) }, () => hm(30 * roll(48))))].sort();
    for (let i = 0; i < 3000; i++) {
      const [a, b, c] = [some(), some(), some()];
      const first = hm(1 + 30 * roll(40));
      const second = hm(5 + 30 * roll(47));
      if (second <= first) continue;
      const vs = [version(1, '', a), version(2, first, b), version(3, second, c)];
      const marked = new Set(
        dosesOn(vs.slice(0, 2), DAY, Z)
          .map((d) => d.hhmm)
          .filter((t) => t < second && roll(2) === 0),
      );
      const list = dosesOn(vs, DAY, Z, (t) => [...marked].some((m) => at(m) === t));
      const shown = list.map((d) => d.hhmm);
      const missing = c.filter((t) => t > second && !shown.includes(t));
      const label = `${a} -> ${b} at ${first} -> ${c} at ${second}, marked ${[...marked]}`;
      expect(shown, label).toEqual(expect.arrayContaining([...marked]));
      expect(missing.length, label).toBeLessThanOrEqual(marked.size);
      for (const t of missing)
        expect(
          list.some((d) => marked.has(d.hhmm) && d.movedTo?.hhmm === t),
          `${label}: ${t}`,
        ).toBe(true);
    }
  });
});
