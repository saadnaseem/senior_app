import type { Context } from 'hono';
import type { ZodType } from 'zod';
import { ERRORS, type ErrorCode } from '../../shared/errors';

export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    public extra: Record<string, unknown> = {},
    message?: string,
  ) {
    super(message ?? ERRORS[code][1]);
  }
}

export function errorResponse(c: Context, err: AppError) {
  const status = ERRORS[err.code][0];
  return c.json({ error: { code: err.code, message: err.message, ...err.extra } }, status);
}

/** Parse and validate a JSON body; any problem is `invalid_input`. */
export async function readBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError('invalid_input');
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError('invalid_input', {
      fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? '')))],
    });
  }
  return parsed.data;
}

export function inviteUrl(c: Context, token: string): string {
  return `${new URL(c.req.url).origin}/join/${token}`;
}
