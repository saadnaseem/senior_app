// 002 FR-139 (review of build-dec23): several times moved at once, starting now. Each new time
// belongs to the old one in the same place in the day, so tonight's dose is never left out.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, freezeClock, setupCircle } from './helpers';

const DAY = '2026-12-06';
/** An instant on Dad's clock (Karachi, UTC+5). */
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+05:00`);
type D = {
  hhmm: string;
  at: string;
  record: { status: string } | null;
  movedTo: { hhmm: string } | null;
  movedFrom?: { hhmm: string };
};

/** Insulin at `times` from the morning on; `given` ones marked; then, at `when`, new times now. */
async function moved(times: string[], given: string[], when: string, next: string[]) {
  const advance = freezeClock(at('00:30'));
  const { owner } = await setupCircle();
  const base = { kind: 'insulin', name: 'Insulin' };
  const item = (await owner.req('POST', '/api/schedule', { ...base, times })).body;
  const doses = async () => (await owner.req('GET', '/api/today')).body.doses as D[];
  advance(at(when) - at('00:30'));
  for (const d of (await doses()).filter((x) => given.includes(x.hhmm)))
    await owner.req('POST', '/api/doses', { itemId: item.id, at: d.at, status: 'given' });
  const put = (version: number, t: string[]) =>
    owner.req('PUT', `/api/schedule/${item.id}`, { ...base, version, times: t, startsNow: true });
  expect((await put(1, next)).status).toBe(200);
  const show = async () =>
    (await doses()).map(
      (d) =>
        `${d.hhmm}${d.record ? ` ${d.record.status}` : ''}${d.movedTo ? ` to ${d.movedTo.hhmm}` : ''}${d.movedFrom ? ` from ${d.movedFrom.hhmm}` : ''}`,
    );
  return { owner, show, put, advance };
}

describe('FR-139 several times moved at once', () => {
  it('FR-139: four doses 3 hours later, the first one given: the other three stay, and 11 PM alerts', async () => {
    const { owner, show } = await moved(['08:00', '12:00', '16:00', '20:00'], ['08:00'], '09:00', [
      '11:00',
      '15:00',
      '19:00',
      '23:00',
    ]);
    expect(await show()).toEqual(['08:00 given to 11:00', '15:00', '19:00', '23:00']);
    const sent: string[] = [];
    setOutbound(async (url, init) => {
      if (url.includes('/sendMessage')) sent.push(String(init?.body));
      return Response.json({ ok: true });
    });
    await owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
    sent.length = 0;
    await sweep(env, at('11:00'));
    await sweep(env, at('11:00') + 30 * MIN);
    expect(sent).toEqual([]);
    await sweep(env, at('23:00'));
    expect(sent.join()).toContain('11:00 PM');
  });

  it('FR-139: 8 AM given and noon become 11 AM and 3 PM: 3 PM is noon’s dose', async () => {
    const { show } = await moved(['08:00', '12:00'], ['08:00'], '09:00', ['11:00', '15:00']);
    expect(await show()).toEqual(['08:00 given to 11:00', '15:00']);
  });

  it('FR-139: all moved earlier: each keeps its place', async () => {
    const { show } = await moved(['08:00', '16:00', '20:00'], ['08:00'], '09:00', [
      '07:00',
      '15:00',
      '19:00',
    ]);
    expect(await show()).toEqual(['08:00 given to 07:00', '15:00', '19:00']);
  });

  it('FR-139: D-029 still holds: one time moved after it was given is one dose, twice over', async () => {
    const { show, put, advance } = await moved(['08:00', '20:00'], ['08:00'], '09:00', [
      '10:00',
      '20:00',
    ]);
    expect(await show()).toEqual(['08:00 given to 10:00', '20:00']);
    advance(MIN);
    expect((await put(2, ['11:00', '21:00'])).status).toBe(200);
    expect(await show()).toEqual(['08:00 given to 11:00', '21:00']);
  });

  it('FR-139: nothing given: the overdue dose moves to the first new time, the rest follow', async () => {
    const { show } = await moved(['08:00', '12:00'], [], '09:00', ['11:00', '15:00']);
    expect(await show()).toEqual(['11:00 from 08:00', '15:00']);
  });
});
