import { z } from 'zod';
import { MEMBER_NAME_MAX, RECIPIENT_NAME_MAX, validateName } from './names';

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
