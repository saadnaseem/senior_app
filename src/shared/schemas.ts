import { GAP_HOURS, MAX_PER_DAY } from './asNeeded';
import { z } from 'zod';
import { EMERGENCY_LIMITS, isPhone } from './emergency';
import { PIN_RE } from './pin';
import { MEMBER_NAME_MAX, RECIPIENT_NAME_MAX, validateName } from './names';
import {
  DOSE_TEXT_MAX,
  ITEM_KINDS,
  ITEM_NAME_MAX,
  MAX_TIMES,
  UNIT_MAX,
  USUAL_BY_MAX,
  optionalText,
} from './schedule';
import { isValidHHMM } from './tz';
import { REASON_MAX } from './today';
import { BP, NOTE_ITEM_MAX, NOTE_MAX, urineAmountsProblem } from './measurements';
import { REASON_LIMIT, isEmergencyNumber } from './companion';
import { MAX_DOSES, MAX_DRAFTS, MAX_TEXT } from './speech';

export { PIN_RE };

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const name = (max: number) =>
  z
    .string()
    .max(200)
    .refine((v) => validateName(v, max).ok, { message: 'name' });

export const pin = z.string().regex(PIN_RE, 'pin');

/**
 * IMP-172: an instant, as the app sends it: a full date and time with its zone ("Z" or an
 * offset), and a day that exists. Date.parse alone also takes "2026-12-06 10:00" (read in the
 * server's zone), "Dec 13 2026", "12" and 30 February (read as 2 March).
 */
const INSTANT_RE = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
export function isInstant(v: string): boolean {
  const m = INSTANT_RE.exec(v);
  if (!m || Number.isNaN(Date.parse(v))) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const day = new Date(Date.UTC(y, mo - 1, d));
  return day.getUTCMonth() === mo - 1 && day.getUTCDate() === d;
}
const instant = z.string().max(40).refine(isInstant, 'time');

export const setupBody = z.object({
  setupCode: z.string().min(1).max(200),
  recipientName: name(RECIPIENT_NAME_MAX),
  timeZone: z.string().max(64).refine(isTimeZone, 'timeZone'),
  adminName: name(MEMBER_NAME_MAX),
  pin,
});

// 001 FR-041: the invite token travels in the body, never in the request address.
const inviteToken = z.string().max(100);
export const inviteLookupBody = z.object({ token: inviteToken });

export const pinBody = z.object({ token: inviteToken, pin: z.string().max(20) });

export const joinBody = z
  .object({
    token: inviteToken,
    joinTicket: z.string().min(1).max(300),
    memberId: z.string().min(1).max(64).optional(),
    newName: z.string().max(200).optional(),
  })
  .refine((b) => (b.memberId === undefined) !== (b.newName === undefined), 'one of');

// 001 FR-058, FR-060 (IMP-001)
export const joinRequestBody = z.object({
  token: inviteToken,
  joinTicket: z.string().min(1).max(300),
  memberId: z.string().min(1).max(64),
});
export const requestCheckBody = z.object({
  token: inviteToken,
  requestId: z.string().min(1).max(64),
});
export const ownerBody = joinRequestBody.extend({ setupCode: z.string().min(1).max(200) });
export const letInBody = z.object({ letIn: z.boolean() });

export const patchMemberBody = z
  .object({ name: z.string().max(200).optional(), isAdmin: z.boolean().optional() })
  .refine((b) => (b.name === undefined) !== (b.isAdmin === undefined), 'one of');

/** `endpoint`: this phone's alert subscription, which a new PIN keeps (001 FR-017). */
export const newPinBody = z.object({ newPin: pin, endpoint: z.string().max(1000).optional() });

const optional = (max: number) =>
  z
    .string()
    .max(200)
    .nullable()
    .optional()
    .refine((v) => [...(optionalText(v) ?? '')].length <= max, { message: 'too_long' });

const times = z
  .array(z.string().refine(isValidHHMM, 'time'))
  .max(MAX_TIMES) // at least one, except for custom items (checked on the Worker)
  .refine((t) => new Set(t).size === t.length, { message: 'duplicate_time' });

const itemFields = {
  name: name(ITEM_NAME_MAX),
  doseText: optional(DOSE_TEXT_MAX),
  usualBy: optional(USUAL_BY_MAX),
  unit: optional(UNIT_MAX),
  // 012 FR-1112.
  range: z
    .tuple([z.number().finite().nullable(), z.number().finite().nullable()])
    .nullable()
    .optional(),
  // 013 FR-1301: an as-needed medicine (no times) and its limits.
  asNeeded: z
    .object({
      gapHours: z.number().int().min(GAP_HOURS.min).max(GAP_HOURS.max).nullable(),
      maxPerDay: z.number().int().min(MAX_PER_DAY.min).max(MAX_PER_DAY.max).nullable(),
    })
    .nullable()
    .optional(),
  // 002 FR-147 (IMP-287): the High-alert tick; left out = not touched.
  highAlert: z.boolean().nullable().optional(),
  times,
};

export const newItemBody = z.object({
  kind: z.enum(ITEM_KINDS),
  // 002 FR-132 (IMP-068): count today's doses whose time already passed (they show as overdue).
  countToday: z.boolean().optional(),
  // 002 FR-136 (IMP-096): an Other item kept as Exercise.
  exercise: z.boolean().optional(),
  ...itemFields,
});
export const editItemBody = z.object({
  version: z.number().int().min(1),
  startsTomorrow: z.boolean().optional(),
  // 002 FR-110 (IMP-284): also start a change that is waiting for tomorrow.
  startsNow: z.boolean().optional(),
  ...itemFields,
});
export const stopItemBody = z.object({ version: z.number().int().min(1) });

export const doseBody = z.object({
  itemId: z.string().min(1).max(64),
  at: instant,
  status: z.enum(['given', 'skipped']),
  reason: optional(REASON_MAX),
  givenAt: instant.optional(),
});

const int = z.number().int().min(-100000).max(100000);
const takenAt = instant.optional();

/** 004 FR-347 (IMP-247): one per open sheet. */
const requestId = z
  .string()
  .regex(/^[A-Za-z0-9-]{8,64}$/)
  .optional();

export const measurementBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bp'),
    systolic: int,
    diastolic: int,
    pulse: int.nullable().optional(),
    note: optional(NOTE_MAX), // 004 FR-320
    takenAt,
    dose: z.object({ itemId: z.string().min(1).max(64), at: instant }).optional(),
    requestId,
  }),
  z.object({
    kind: z.literal('urine'),
    volumeMl: int,
    note: optional(NOTE_MAX),
    takenAt,
    requestId,
  }),
  z.object({
    kind: z.literal('custom'),
    itemId: z.string().min(1).max(64),
    value: z.number().finite().nullable(),
    // 012 FR-1114 (IMP-214): the unit the number was typed under; absent from older phones.
    unit: z.string().max(200).nullable().optional(),
    // 004 FR-351: the route holds every item but Note to NOTE_MAX.
    note: optional(NOTE_ITEM_MAX),
    takenAt,
    // 013 FR-1306: the family saw the as-needed check and chose to give it.
    confirmed: z.boolean().optional(),
    dose: z.object({ itemId: z.string().min(1).max(64), at: instant }).optional(),
    requestId,
  }),
]);

/** 017: a phone's recording (base64), or typed words (FR-1716). */
export const speechReadBody = z.union([
  z.object({ audio: z.string().min(1), type: z.string().max(80) }),
  z.object({ text: z.string().trim().min(1).max(MAX_TEXT) }),
]);
const spokenDose = z.object({ itemId: z.string().min(1).max(64), at: instant });
/** FR-1746: `dose` is the check a reading also ticks. */
const spokenAt = { takenAt: instant, dose: spokenDose.optional() };
/** 017 FR-1733: the checked readings, saved together. */
export const speechSaveBody = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  entries: z
    .array(
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('urine'), volumeMl: int, takenAt: instant }),
        z.object({
          kind: z.literal('bp'),
          systolic: int,
          diastolic: int,
          pulse: int.nullable(),
          ...spokenAt,
        }),
        z.object({
          kind: z.literal('custom'),
          itemId: z.string().min(1).max(64),
          value: z.number().finite().nullable(),
          // 012 FR-1114: the unit on the card; absent from older phones.
          unit: z.string().max(200).nullable().optional(),
          ...spokenAt,
        }),
        // Phase B (FR-1740 to FR-1744).
        z.object({
          kind: z.literal('dose'),
          action: z.enum(['given', 'skipped', 'undo']),
          itemId: z.string().min(1).max(64),
          /** Null: an as-needed medicine. */
          at: instant.nullable(),
          takenAt: instant.nullable(),
          recordId: z.string().max(64).optional(),
          /** As needed: the question the person answered yes to (FR-1742). Another one is asked. */
          confirmed: z.string().max(100).optional(),
        }),
      ]),
    )
    .min(1)
    .max(MAX_DRAFTS + MAX_DOSES),
});
export const speechSwitchBody = z.object({ on: z.boolean() });
/** 004 FR-352 (IMP-302): four whole amounts, 1 to 2,000 mL, rising. */
export const urineAmountsBody = z
  .object({ amounts: z.array(z.number().int()).length(4) })
  .refine((b) => !urineAmountsProblem(b.amounts), { path: ['amounts'] });
/** 019 FR-1901, NFR-1904: on needs an emergency number and the admin's word that the plan is paid. */
export const companionSwitchBody = z.union([
  z.object({ on: z.literal(false) }),
  z.object({
    on: z.literal(true),
    paidPlan: z.literal(true),
    number: z.string().trim().refine(isEmergencyNumber),
  }),
]);
export const helpBody = z.object({ reason: z.string().trim().max(REASON_LIMIT).default('') });

/** 003 FR-216. */
/** 003 FR-276: Give all for one time; every dose is the same care day. */
export const giveAllBody = z.object({
  doses: z
    .array(z.object({ itemId: z.string().min(1).max(64), at: instant }))
    .min(2)
    .max(30), // the schedule's most items (002 FR-131)
  givenAt: instant.optional(),
});

export const doseTimeBody = z.object({ givenAt: instant });

export const doseRefBody = z.object({
  itemId: z.string().min(1).max(64),
  at: instant,
});

/** 006 FR-508: the evening summary's hour, or null to turn it off. */
export const summaryBody = z.object({
  hour: z.number().int().min(18).max(23).nullable(),
});

/** 004 FR-340: a limit for either number, or neither (off). */
export const bpLimitBody = z
  .object({
    // IMP-345: never above the highest reading that can be entered, or it could never alert.
    systolic: z.number().int().min(100).max(BP.sysMax).nullable(),
    diastolic: z.number().int().min(50).max(BP.diaMax).nullable(),
  })
  // IMP-173: "100/200 or higher" is a mistyped limit that would alert on every reading.
  .refine((b) => b.systolic === null || b.diastolic === null || b.diastolic < b.systolic, {
    path: ['diastolic'],
    message: 'The bottom limit should be lower than the top one.',
  });

export const telegramBody = z.object({
  chatId: z.string().regex(/^-?\d{1,20}$/),
  chatTitle: z.string().min(1).max(120),
});

/**
 * 007 FR-615 (audit 2026-12-10 M-3, IMP-131): the browsers' own push services. A phone can only
 * subscribe with one of these, on the standard port, so the server never posts to any other host.
 */
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
];
const PUSH_HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

export function isPushService(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.port !== '' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return PUSH_HOSTS.includes(host) || PUSH_HOST_SUFFIXES.some((s) => host.endsWith(s));
}

const pushEndpoint = z.string().url().max(1000).startsWith('https://');

export const pushSubBody = z.object({
  endpoint: pushEndpoint.refine(isPushService, 'Not a known push service'),
  keys: z.object({ p256dh: z.string().min(80).max(120), auth: z.string().min(16).max(40) }),
});

/** FR-601: Turn off names any endpoint the phone had, so an old one can still be removed. */
export const pushUnsubBody = z.object({ endpoint: pushEndpoint });

/** 007 FR-609: sign-out may name this phone's push endpoint so the server drops it. */
export const logoutBody = z.object({ endpoint: z.string().max(1000).optional() });

const plainText = (max: number) =>
  z
    .string()
    .max(max * 4)
    .refine((v) => [...v.trim()].length <= max, { message: 'too_long' });

/** 015 FR-1507 (D-041). */
export const emergencyInfo = z.object({
  dob: plainText(EMERGENCY_LIMITS.dob),
  allergies: plainText(EMERGENCY_LIMITS.long),
  conditions: plainText(EMERGENCY_LIMITS.long),
  notes: plainText(EMERGENCY_LIMITS.long),
  contacts: z
    .array(
      z.object({
        name: plainText(EMERGENCY_LIMITS.name).refine((v) => v.trim() !== '', {
          message: 'required',
        }),
        role: plainText(EMERGENCY_LIMITS.role),
        phone: z.string().max(EMERGENCY_LIMITS.phone).refine(isPhone, { message: 'phone' }),
      }),
    )
    .max(EMERGENCY_LIMITS.contacts),
});
export const emergencyBody = z.object({ version: z.number().int().min(0), info: emergencyInfo });
