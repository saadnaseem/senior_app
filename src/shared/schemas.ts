import { z } from 'zod';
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
import { NOTE_MAX } from './measurements';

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

export const newPinBody = z.object({ newPin: pin });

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
  ...itemFields,
});
export const stopItemBody = z.object({ version: z.number().int().min(1) });

export const doseBody = z.object({
  itemId: z.string().min(1).max(64),
  at: z.string().min(1).max(40),
  status: z.enum(['given', 'skipped']),
  reason: optional(REASON_MAX),
  givenAt: z.string().max(40).optional(),
});

const int = z.number().int().min(-100000).max(100000);
const takenAt = z.string().max(40).optional();

export const measurementBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bp'),
    systolic: int,
    diastolic: int,
    pulse: int.nullable().optional(),
    note: optional(NOTE_MAX), // 004 FR-320
    takenAt,
    dose: z.object({ itemId: z.string().min(1).max(64), at: z.string().min(1).max(40) }).optional(),
  }),
  z.object({ kind: z.literal('urine'), volumeMl: int, note: optional(NOTE_MAX), takenAt }),
  z.object({
    kind: z.literal('custom'),
    itemId: z.string().min(1).max(64),
    value: z.number().finite().nullable(),
    note: optional(NOTE_MAX),
    takenAt,
    dose: z.object({ itemId: z.string().min(1).max(64), at: z.string().min(1).max(40) }).optional(),
  }),
]);

/** 003 FR-216. */
export const doseTimeBody = z.object({ givenAt: z.string().min(1).max(40) });

export const doseRefBody = z.object({
  itemId: z.string().min(1).max(64),
  at: z.string().min(1).max(40),
});

/** 004 FR-340: a limit for either number, or neither (off). */
export const bpLimitBody = z.object({
  systolic: z.number().int().min(100).max(300).nullable(),
  diastolic: z.number().int().min(50).max(200).nullable(),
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
