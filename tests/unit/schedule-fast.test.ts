// FR-141 (improvements IMP-026): the cached offsets and the version skipping give exactly what the
// code gave before. The reference functions below are the pre-IMP-026 code, copied unchanged
// except that the dose instant is passed in (so the FR-140 gap rule is the same on both sides).
import { describe, expect, it } from 'vitest';
import { scheduledOn, type ItemVersion } from '../../src/shared/schedule';
import { addDays, doseInstant, localToUtc } from '../../src/shared/tz';

const MIN = 60_000;

const refFormatters = new Map<string, Intl.DateTimeFormat>();
function refOffset(ms: number, zone: string): number {
  const p: Record<string, number> = {};
  let f = refFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    refFormatters.set(zone, f);
  }
  for (const part of f.formatToParts(new Date(ms))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  const wall = Date.UTC(p.year!, p.month! - 1, p.day!, p.hour! % 24, p.minute!, p.second!);
  return wall - Math.floor(ms / 1000) * 1000;
}

function refLocalToUtc(date: string, hhmm: string, zone: string): number {
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(':').map(Number) as [number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const before = refOffset(asUtc - 24 * 60 * MIN, zone);
  const after = refOffset(asUtc + 24 * 60 * MIN, zone);
  const matches = [asUtc - before, asUtc - after]
    .filter((t) => refOffset(t, zone) === asUtc - t)
    .sort((a, b) => a - b);
  if (matches.length) return matches[0]!;
  let lo = Math.min(asUtc - before, asUtc - after);
  let hi = Math.max(asUtc - before, asUtc - after);
  const startOffset = refOffset(lo, zone);
  while (hi - lo > MIN) {
    const mid = lo + Math.floor((hi - lo) / 2 / MIN) * MIN;
    if (refOffset(mid, zone) === startOffset) lo = mid;
    else hi = mid;
  }
  return hi;
}

function refVersionAt(versions: ItemVersion[], instant: number): ItemVersion | null {
  let best: ItemVersion | null = null;
  for (const v of versions) {
    if (Date.parse(v.effectiveFrom) > instant) continue;
    if (!best || v.version > best.version) best = v;
  }
  return best && best.change !== 'stop' ? best : null;
}

function refDosesOn(
  versions: ItemVersion[],
  date: string,
  zone: string,
  recorded: (at: number) => boolean,
) {
  const doses: { hhmm: string; at: number; version: ItemVersion }[] = [];
  const seen = new Set<string>();
  for (const v of versions) {
    for (const hhmm of v.times) {
      if (seen.has(hhmm)) continue;
      const at = doseInstant(date, hhmm, zone);
      const inForce = refVersionAt(versions, at);
      if (inForce && inForce.version === v.version) {
        doses.push({ hhmm, at, version: v });
        seen.add(hhmm);
      }
    }
  }
  for (const v of [...versions].sort((a, b) => b.version - a.version)) {
    if (v.change === 'stop') continue;
    for (const hhmm of v.times) {
      if (seen.has(hhmm)) continue;
      const at = doseInstant(date, hhmm, zone);
      if (at < Date.parse(v.effectiveFrom) || !recorded(at)) continue;
      doses.push({ hhmm, at, version: v });
      seen.add(hhmm);
    }
  }
  return doses.sort((a, b) => a.at - b.at);
}

const ZONES = ['America/New_York', 'Europe/London', 'Asia/Karachi', 'Australia/Lord_Howe'];
const pad = (n: number) => String(n).padStart(2, '0');

/** A deterministic pseudo-random sequence, so a failure can be replayed. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe('FR-141 faster dose maths, same answers', () => {
  it(
    'FR-141: localToUtc equals the old search for every day of 2027 in four zones',
    { timeout: 60_000 },
    () => {
      const times = ['00:00', '00:30', '01:00', '01:30', '02:00', '02:15', '02:30', '02:45'];
      for (let h = 3; h < 24; h += 2) times.push(`${pad(h)}:00`, `${pad(h)}:59`);
      let n = 0;
      for (const zone of ZONES) {
        for (let date = '2027-01-01'; date < '2028-01-01'; date = addDays(date, 1)) {
          for (const hhmm of times) {
            expect(localToUtc(date, hhmm, zone), `${zone} ${date} ${hhmm}`).toBe(
              refLocalToUtc(date, hhmm, zone),
            );
            n++;
          }
        }
      }
      expect(n).toBeGreaterThan(40_000);
    },
  );

  it(
    'FR-141: dosesOn equals the old loop on random multi-version schedules and records',
    { timeout: 60_000 },
    () => {
      const rand = rng(42);
      for (let trial = 0; trial < 60; trial++) {
        const zone = ZONES[trial % ZONES.length]!;
        const n = 1 + Math.floor(rand() * 6);
        const versions: ItemVersion[] = [];
        for (let k = 1; k <= n; k++) {
          const stop = k === n && rand() < 0.3;
          // Effective-froms fall anywhere in March 2027 (spans the US and UK changes), and are not
          // always in version order (a "start tomorrow" edit can be overtaken).
          const from = Date.UTC(2027, 2, 1) + Math.floor(rand() * 31 * 24 * 60) * MIN;
          const times = stop
            ? []
            : [
                ...new Set(
                  Array.from({ length: 1 + Math.floor(rand() * 4) }, () => {
                    return `${pad(Math.floor(rand() * 24))}:${pad(Math.floor(rand() * 4) * 15)}`;
                  }),
                ),
              ].sort();
          versions.push({
            version: k,
            name: `v${k}`,
            doseText: null,
            usualBy: null,
            times,
            unit: null,
            effectiveFrom: new Date(from).toISOString(),
            change: k === 1 ? 'add' : stop ? 'stop' : 'edit',
          });
        }
        const marked = new Set<number>();
        for (let date = '2027-02-27'; date <= '2027-04-03'; date = addDays(date, 1)) {
          // Mark some instants, old times included, so FR-117's kept doses are covered.
          for (const v of versions)
            for (const hhmm of v.times) if (rand() < 0.3) marked.add(doseInstant(date, hhmm, zone));
          const recorded = (at: number) => marked.has(at);
          expect(scheduledOn(versions, date, zone, recorded), `${trial} ${zone} ${date}`).toEqual(
            refDosesOn(versions, date, zone, recorded),
          );
        }
      }
    },
  );
});
