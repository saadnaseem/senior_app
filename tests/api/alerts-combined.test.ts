import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { groupText } from '../../src/shared/alerts';
import { sweep } from '../../src/worker/lib/alerts';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const keys = {
  p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
  auth: 'tBHItJI5svbpez7KI4CCXg',
};

async function world() {
  // 07:00 in Karachi; three items at 08:00 (03:00Z), one at 09:00.
  const start = Date.parse('2026-12-06T02:00:00Z');
  const advance = freezeClock(start);
  const c = await setupCircle();
  const add = async (kind: string, name: string, time: string) =>
    (await c.owner.req('POST', '/api/schedule', { kind, name, times: [time] })).body;
  const insulin = await add('insulin', 'Insulin', '08:00');
  const pills = await add('medicine', 'Morning pills', '08:00');
  const bp = await add('bp', 'BP check', '08:00');
  await add('medicine', 'Vitamin', '09:00');
  const ayesha = new Phone('203.0.113.2');
  await joinAs(ayesha, c.token, { newName: 'Ayesha' });
  const tg: string[] = [];
  const push: string[] = [];
  setOutbound(async (url, init) => {
    if (url.includes('/sendMessage')) tg.push(String(init?.body ?? ''));
    if (url.startsWith('https://fcm.googleapis.com/fcm/send')) push.push(url);
    if (url.includes('api.telegram.org')) return Response.json({ ok: true });
    return new Response(null, { status: 201 });
  });
  await c.owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  await c.owner.req('POST', '/api/alerts/push/subscribe', {
    endpoint: 'https://fcm.googleapis.com/fcm/send/sub/o',
    keys,
  });
  await ayesha.req('POST', '/api/alerts/push/subscribe', {
    endpoint: 'https://fcm.googleapis.com/fcm/send/sub/a',
    keys,
  });
  tg.length = 0;
  push.length = 0;
  let elapsed = 0;
  const to = (min: number) => {
    advance(min * MIN - elapsed);
    elapsed = min * MIN;
  };
  const run = () => sweep(env, start + elapsed);
  const at = '2026-12-06T03:00:00.000Z';
  return { ...c, ayesha, insulin, pills, bp, tg, push, to, run, at };
}

describe('CK-59 doses at the same time get one alert (IMP-024)', () => {
  it('FR-412: three doses at 08:00 send one Telegram message and one push per phone', async () => {
    const { to, run, tg, push } = await world();
    to(60);
    const r = await run();
    expect(r.sent).toBe(3);
    expect(tg).toHaveLength(1);
    expect(tg[0]).toContain('3 doses at 8:00 AM are due now: Insulin, Morning pills, BP check.');
    expect(push.sort()).toEqual([
      'https://fcm.googleapis.com/fcm/send/sub/a',
      'https://fcm.googleapis.com/fcm/send/sub/o',
    ]);
    expect((await run()).sent).toBe(0);
  });

  it('FR-412: once one is given, the overdue alert names the other two only', async () => {
    const { to, run, tg, owner, insulin, at } = await world();
    to(60);
    await run();
    await owner.req('POST', '/api/doses', { itemId: insulin.id, at, status: 'given' });
    tg.length = 0;
    to(90);
    expect((await run()).sent).toBe(2);
    expect(tg).toHaveLength(1);
    expect(tg[0]).toContain('2 doses at 8:00 AM are overdue and nobody has marked them');
    expect(tg[0]).toContain('Morning pills, BP check');
    expect(tg[0]).not.toContain('Insulin');
  });

  it('FR-412: a phone that ended the alarm for every dose gets no push; the group still does', async () => {
    const { to, run, tg, push, ayesha, insulin, pills, bp, at } = await world();
    to(60);
    await run();
    for (const item of [insulin, pills, bp])
      await ayesha.req('POST', '/api/alerts/end', { itemId: item.id, at });
    push.length = 0;
    tg.length = 0;
    to(90);
    await run();
    expect(push).toEqual(['https://fcm.googleapis.com/fcm/send/sub/o']);
    expect(tg).toHaveLength(1);
  });

  it('FR-412: snooze-over alerts stay one per dose', async () => {
    const { to, run, tg, ayesha, insulin, at } = await world();
    to(60);
    await run();
    to(65);
    await ayesha.req('POST', '/api/alerts/snooze', { itemId: insulin.id, at });
    tg.length = 0;
    to(75);
    await run();
    expect(tg).toHaveLength(1);
    expect(tg[0]).toContain('Insulin 8:00 AM is still not marked (Ayesha snoozed it)');
  });

  it('FR-412: words for one dose are the usual ones', () => {
    const d = { name: 'Insulin', hhmm: '08:00', doseText: '10 units', usualBy: null };
    expect(groupText([d], 'reminder', 0, 'Dad').body).toBe(
      'Dad: Insulin 8:00 AM is due now. 10 units',
    );
    expect(groupText([d, { ...d, name: 'Pills' }], 'still', 45, 'Dad').body).toBe(
      'Dad: 2 doses at 8:00 AM are 45 min late and still not marked: Insulin, Pills.',
    );
  });
});
