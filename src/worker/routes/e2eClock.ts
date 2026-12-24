// Tech-stack §8 (IMP-294): the settable clock of the local e2e clock server, and of nothing else.
import { Hono } from 'hono';
import { z } from 'zod';
import type { Env } from '../env';
import { nowIso, startClockAt } from '../lib/clock';
import { AppError } from '../lib/http';

const body = z.object({ now: z.string().datetime().nullable() });

export const e2eClock = new Hono<{ Bindings: Env }>();

/** Two locks: the variable only the e2e server has, and an address only this computer has. */
e2eClock.use('*', async (c, next) => {
  if (c.env.E2E_CLOCK !== 'on' || new URL(c.req.url).hostname !== 'localhost') return c.notFound();
  await next();
});

e2eClock.post('/', async (c) => {
  const r = body.safeParse(await c.req.json().catch(() => null));
  if (!r.success) throw new AppError('invalid_input', { fields: ['now'] });
  startClockAt(r.data.now === null ? null : Date.parse(r.data.now));
  return c.json({ now: nowIso() });
});
