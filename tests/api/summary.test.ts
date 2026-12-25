// 006 FR-506 to FR-509 (D-030): the evening summary to the family's Telegram group.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { setOutbound } from '../../src/worker/lib/outbound';
import { sendSummary } from '../../src/worker/lib/summary';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const H = 60 * MIN;
// 6 Dec 07:00 in Karachi (UTC+5).
const START = Date.parse('2026-12-06T02:00:00Z');
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return START + ((h! - 7) * 60 + m!) * MIN;
};

function telegram(status = 200) {
  const sent: string[] = [];
  const box = { status };
  setOutbound(async (url, init) => {
    if (url.includes('/sendMessage')) {
      sent.push(JSON.parse(String(init?.body)).text as string);
      return Response.json({ ok: box.status === 200 }, { status: box.status });
    }
    return Response.json({ ok: true });
  });
  return { sent, box };
}

async function family() {
  const advance = freezeClock(START);
  const c = await setupCircle();
  const tg = telegram();
  await c.owner.req('POST', '/api/alerts/telegram', { chatId: '-1001234', chatTitle: 'Dad care' });
  await c.owner.req('GET', '/api/today'); // records the app link (FR-505)
  tg.sent.length = 0;
  return { ...c, ...tg, advance };
}

describe('FR-506/FR-507 the evening summary', () => {
  it('FR-507: one message at 9 PM with doses, skips, not marked, to come and readings', async () => {
    const { owner, sent, advance } = await family();
    const add = (b: object) => owner.req('POST', '/api/schedule', b).then((r) => r.body);
    const pills = await add({ kind: 'medicine', name: 'Morning pills', times: ['08:00'] });
    const vit = await add({ kind: 'medicine', name: 'Vitamin D', times: ['09:00'] });
    await add({ kind: 'medicine', name: 'Evening pills', times: ['20:00'] });
    await add({ kind: 'insulin', name: 'Night insulin', times: ['23:30'] });
    const sugar = await add({ kind: 'custom', name: 'Blood sugar', unit: 'mg/dL', times: [] });
    advance(at('09:10') - START);
    const doses = (await owner.req('GET', '/api/today')).body.doses;
    const of = (id: string) => doses.find((d: { itemId: string }) => d.itemId === id).at;
    await owner.req('POST', '/api/doses', { itemId: pills.id, at: of(pills.id), status: 'given' });
    await owner.req('POST', '/api/doses', {
      itemId: vit.id,
      at: of(vit.id),
      status: 'skipped',
      reason: 'Dad refused',
    });
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 128, diastolic: 80 });
    advance(at('13:00') - at('09:10'));
    await owner.req('POST', '/api/measurements', { kind: 'bp', systolic: 132, diastolic: 84 });
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 1200 });
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 250 });
    await owner.req('POST', '/api/measurements', { kind: 'custom', itemId: sugar.id, value: 123 });

    expect(await sendSummary(env, at('20:59'))).toBe('not-yet');
    expect(sent).toEqual([]);
    expect(await sendSummary(env, at('21:00'))).toBe('sent');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.split('\n')).toEqual([
      'Dad · Sun 6 Dec · evening summary',
      'Doses: 1 of 3 given · 1 skipped',
      'Skipped: Vitamin D 9:00 AM (Dad refused)',
      'Not marked: Evening pills 8:00 PM',
      'Still to come: Night insulin 11:30 PM',
      'BP: 132/84 at 1:00 PM (2 readings today)',
      'Urine: 1,450 mL (2 entries)',
      'Blood sugar: 123 mg/dL at 1:00 PM',
      expect.stringMatching(/^http.*\/$/),
    ]);
    // FR-506: never twice the same day.
    expect(await sendSummary(env, at('21:01'))).toBe('done');
    expect(await sendSummary(env, at('21:30'))).toBe('done');
    expect(sent).toHaveLength(1);
  });

  it('FR-506: two sweeps at once send it once', async () => {
    const { sent } = await family();
    const r = await Promise.all([sendSummary(env, at('21:00')), sendSummary(env, at('21:00'))]);
    expect(r.sort()).toEqual(['done', 'sent']);
    expect(sent).toHaveLength(1);
  });

  it('FR-507: a quiet day says so; FR-506 the next day sends again', async () => {
    const { sent } = await family();
    await sendSummary(env, at('21:00'));
    expect(sent[0]).toContain('Nothing was logged today.');
    expect(await sendSummary(env, at('21:00') + 24 * H)).toBe('sent');
    expect(sent).toHaveLength(2);
  });

  it('FR-509: a failed send is recorded and tried again within the hour, not after', async () => {
    const { owner, sent, box } = await family();
    box.status = 500;
    expect(await sendSummary(env, at('21:00'))).toBe('failed');
    const s = (await owner.req('GET', '/api/alerts/settings')).body;
    // IMP-357: with its time in front, as an alert's failure (FR-503).
    expect(s.telegram.lastError).toMatch(new RegExp(`^${new Date(at('21:00')).toISOString()} `));
    box.status = 200;
    expect(await sendSummary(env, at('21:05'))).toBe('sent');
    expect((await owner.req('GET', '/api/alerts/settings')).body.telegram.lastError).toBeNull();
    // A day whose window passed is skipped, not sent late.
    box.status = 500;
    await sendSummary(env, at('21:00') + 24 * H);
    box.status = 200;
    expect(await sendSummary(env, at('22:00') + 24 * H)).toBe('not-yet');
    // Each failed send is tried 3 times by sendTelegram (FR-503): 3 + 1 + 3, and none on 22:00.
    expect(sent.length).toBe(7);
  });
});

describe('FR-508 admins choose the hour or turn it off', () => {
  it('FR-508: default 9 PM; admin moves it or turns it off; a member cannot', async () => {
    const { owner, token, sent } = await family();
    expect((await owner.req('GET', '/api/alerts/settings')).body.summaryHour).toBe(21);
    const ayesha = new Phone('203.0.113.2');
    await joinAs(ayesha, token, { newName: 'Ayesha' });
    expect((await ayesha.req('POST', '/api/alerts/summary', { hour: 20 })).status).toBe(403);
    expect((await owner.req('POST', '/api/alerts/summary', { hour: 17 })).status).toBe(400);
    expect((await owner.req('POST', '/api/alerts/summary', { hour: 20 })).body.summaryHour).toBe(
      20,
    );
    expect(await sendSummary(env, at('20:00'))).toBe('sent');
    await owner.req('POST', '/api/alerts/summary', { hour: null });
    expect((await ayesha.req('GET', '/api/alerts/settings')).body.summaryHour).toBeNull();
    expect(await sendSummary(env, at('20:00') + 24 * H)).toBe('off');
    expect(sent).toHaveLength(1);
  });

  it('FR-506: nothing is sent without a connected group', async () => {
    freezeClock(START);
    await setupCircle();
    telegram();
    expect(await sendSummary(env, at('21:00'))).toBe('off');
  });
});
