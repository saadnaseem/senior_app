import { utcToLocal, zonesDiffer } from '../../src/shared/tz';

// IMP-066: the suite places doses around the server's real clock, and some steps need the
// morning dose past and the evening one ahead. So Dad's zone is picked per run, where it is
// late morning now. Zones without daylight saving, one per whole-hour offset, -11 to +14.
const ZONES = [
  'Asia/Karachi', // the usual one, kept whenever it fits
  'Pacific/Pago_Pago',
  'Pacific/Honolulu',
  'Pacific/Marquesas',
  'Pacific/Gambier',
  'Pacific/Pitcairn',
  'America/Phoenix',
  'America/Regina',
  'America/Bogota',
  'America/La_Paz',
  'America/Argentina/Salta',
  'Atlantic/South_Georgia',
  'Atlantic/Cape_Verde',
  'Africa/Abidjan',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'Asia/Dubai',
  'Asia/Dhaka',
  'Asia/Bangkok',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Brisbane',
  'Pacific/Noumea',
  'Pacific/Tarawa',
  'Pacific/Fakaofo',
  'Pacific/Kiritimati',
];

const hourIn = (zone: string, t: number) => Number(utcToLocal(t, zone).hhmm.slice(0, 2));

/** A zone where it is between 09:00 and 13:59 now: room for the whole run either side. */
export function pickZone(t = Date.now()): string {
  // The owner's test phone is in New York: Dad's zone must show a different clock from it.
  const fits = (z: string) =>
    hourIn(z, t) >= 9 && hourIn(z, t) < 14 && zonesDiffer(z, 'America/New_York', t);
  return ZONES.find(fits) ?? ZONES.find((z) => hourIn(z, t) === 11) ?? 'Asia/Karachi';
}

/** Set once per run by playwright.config.ts, so every spec and worker agrees. */
export const ZONE: string = process.env.E2E_ZONE ?? pickZone();
