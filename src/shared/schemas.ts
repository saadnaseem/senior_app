import { z } from 'zod';
import { MEMBER_NAME_MAX, RECIPIENT_NAME_MAX, validateName } from './names';
import {
  DOSE_TEXT_MAX,
  ITEM_KINDS,
  ITEM_NAME_MAX,
  MAX_TIMES,
  USUAL_BY_MAX,
  optionalText,
} from './schedule';
import { isValidHHMM } from './tz';

export const PIN_RE = /^\d{6}$/;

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

export const pinBody = z.object({ pin: z.string().max(20) });

export const joinBody = z
  .object({
    joinTicket: z.string().min(1).max(300),
    memberId: z.string().min(1).max(64).optional(),
    newName: z.string().max(200).optional(),
  })
  .refine((b) => (b.memberId === undefined) !== (b.newName === undefined), 'one of');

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
  .min(1)
  .max(MAX_TIMES)
  .refine((t) => new Set(t).size === t.length, { message: 'duplicate_time' });

const itemFields = {
  name: name(ITEM_NAME_MAX),
  doseText: optional(DOSE_TEXT_MAX),
  usualBy: optional(USUAL_BY_MAX),
  times,
};

export const newItemBody = z.object({ kind: z.enum(ITEM_KINDS), ...itemFields });
export const editItemBody = z.object({ version: z.number().int().min(1), ...itemFields });
export const stopItemBody = z.object({ version: z.number().int().min(1) });
