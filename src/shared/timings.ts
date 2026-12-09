import { z } from 'zod';

/** 003 NFR-213 (IMP-100): the only numbers a phone may send. */
export const TIMING_NAME = /^care:(boot|to:(today|history|schedule|family|day))$/;
export const timingsBody = z.object({
  timings: z
    .array(
      z.object({
        name: z.string().regex(TIMING_NAME),
        ms: z.number().int().min(0).max(60_000),
      }),
    )
    .min(1)
    .max(20),
});
