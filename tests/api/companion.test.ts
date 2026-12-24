import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCircle } from '../../src/worker/lib/db';
import { sweep } from '../../src/worker/lib/alerts';
import { chartTool } from '../../src/worker/lib/companion/chart';
import { raiseHelp } from '../../src/worker/lib/companion/help';
import { now } from '../../src/worker/lib/clock';
import { setOutbound } from '../../src/worker/lib/outbound';
import { MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const ON = { on: true, paidPlan: true, number: '115' };

describe('019 Companion', () => {
  let owner: Phone;
  let member: Phone;
  let ownerId: string;
  let tick: (ms: number) => void;
  let sent: string[];
  let up: boolean;
  beforeEach(async () => {
    tick = freezeClock();
    let token: string;
    ({ owner, token, ownerId } = await setupCircle());
    member = new Phone('203.0.113.9');
    await joinAs(member, token, { newName: 'Ayesha' });
    owner.env = member.env = { ...env, GEMINI_API_KEY: 'test-key' };
    sent = [];
    up = true;
    setOutbound(async (_url, init) => {
      sent.push(String(init?.body));
      return new Response('{"ok":true}', { status: up ? 200 : 400 });
    });
    await env.DB.prepare("UPDATE circle SET telegram_chat_id = '-100'").run();
  });
  afterEach(() => {
    setOutbound(null);
    vi.restoreAllMocks();
  });
  const minute = async (n = 1) => {
    for (let i = 0; i < n; i++) {
      tick(MIN);
      await sweep(env);
    }
  };

  it('FR-1901, NFR-1904: off until an admin gives a number and says the plan is paid', async () => {
    expect((await owner.req('GET', '/api/me')).body.circle.companion).toEqual({
      on: false,
      company: 'Google',
    });
    expect((await member.req('POST', '/api/circle/companion', ON)).status).toBe(403);
    for (const bad of [{ on: true }, { ...ON, paidPlan: false }, { ...ON, number: 'help' }])
      expect((await owner.req('POST', '/api/circle/companion', bad)).status).toBe(400);
    expect((await owner.req('GET', '/api/companion/talk')).body.error.code).toBe('companion_off');
    expect((await owner.req('POST', '/api/companion/help')).body.error.code).toBe('companion_off');
    expect((await owner.req('POST', '/api/circle/companion', ON)).status).toBe(200);
    expect((await owner.req('GET', '/api/companion/talk')).status).toBe(426);
    expect((await owner.req('POST', '/api/circle/companion', { on: false })).status).toBe(200);
    expect((await owner.req('GET', '/api/companion/talk')).body.error.code).toBe('companion_off');
  });

  it('FR-012: nothing for a phone that is not signed in', async () => {
    for (const [m, p] of [
      ['GET', ''],
      ['GET', '/talk'],
      ['POST', '/help'],
    ] as const)
      expect((await new Phone().req(m, `/api/companion${p}`)).status).toBe(401);
  });

  it('001 FR-066: another website cannot open a conversation', async () => {
    await owner.req('POST', '/api/circle/companion', ON);
    const r = await owner.req('GET', '/api/companion/talk', undefined, {
      Origin: 'https://evil.test',
      Upgrade: 'websocket',
    });
    expect(r.body.error.code).toBe('wrong_origin');
  });

  it('NFR-1905: an hour in a day, then it says so; Get help still works', async () => {
    await owner.req('POST', '/api/circle/companion', ON);
    await env.DB.prepare(
      `INSERT INTO companion_talk (id, circle_id, member_id, started_at, seconds)
       SELECT 'a', id, ?, ?, 3600 FROM circle`,
    )
      .bind(ownerId, now().toISOString())
      .run();
    const ask = () => owner.req('GET', '/api/companion/talk', undefined, { Upgrade: 'websocket' });
    expect((await ask()).body.error.code).toBe('companion_day');
    expect((await owner.req('POST', '/api/companion/help')).status).toBe(201);
  });

  it('FR-1930, FR-1935: Get help tells the family, and the message holds no reason', async () => {
    await owner.req('POST', '/api/circle/companion', ON);
    const r = await member.req('POST', '/api/companion/help', { reason: 'chest pain' });
    expect(r.body.reached).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Dad asked for help. Open the app.');
    expect(sent[0]).not.toContain('chest');
    const { alarm, number } = (await owner.req('GET', '/api/companion')).body;
    expect(number).toBe('115');
    expect(alarm).toMatchObject({ from: 'Ayesha', reason: 'chest pain', answeredBy: null });
  });

  it('FR-1933: repeats every 2 minutes, 10 times in all', async () => {
    await owner.req('POST', '/api/circle/companion', ON);
    await member.req('POST', '/api/companion/help');
    await minute();
    expect(sent).toHaveLength(1);
    await minute();
    expect(sent).toHaveLength(2);
    await minute(40);
    expect(sent).toHaveLength(10);
  });

  it('FR-1933, FR-1934: "I’m on it" stops it, and the first one counts', async () => {
    await owner.req('POST', '/api/circle/companion', ON);
    const { id } = (await member.req('POST', '/api/companion/help')).body;
    const a = await owner.req('POST', `/api/companion/help/${id}/answer`);
    expect(a.body.alarm.answeredBy).toBe('Omar');
    await member.req('POST', `/api/companion/help/${id}/answer`);
    expect((await member.req('GET', '/api/companion')).body.alarm.answeredBy).toBe('Omar');
    await minute(10);
    expect(sent).toHaveLength(1);
    tick(60 * MIN);
    expect((await member.req('GET', '/api/companion')).body.alarm).toBeNull();
  });

  it('FR-1930: the button and the AI together ring once; two minutes later it rings again', async () => {
    const circle = (await getCircle(env.DB))!;
    const e = owner.env as typeof env;
    const [a, b] = await Promise.all([
      raiseHelp(e, circle, ownerId, 'button', ''),
      raiseHelp(e, circle, ownerId, 'ai', 'Chest pain'),
    ]);
    expect(a.id).toBe(b.id);
    expect(sent).toHaveLength(1);
    tick(2 * MIN);
    const c = await raiseHelp(e, circle, ownerId, 'ai', 'He fell');
    expect([c.id, sent.length]).toEqual([a.id, 2]);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n, MAX(reason) AS r FROM help_alarm').first(),
    ).toEqual({ n: 1, r: 'He fell' });
  });

  it('FR-1934: says so when nobody was reached, and keeps trying', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    up = false;
    await owner.req('POST', '/api/circle/companion', ON);
    expect((await member.req('POST', '/api/companion/help')).body.reached).toBe(false);
    up = true;
    await minute(2);
    expect((await member.req('GET', '/api/companion')).body.alarm.reached).toBe(true);
  });

  it('FR-1913, FR-1920, FR-1921: what it may read, in words, and nothing private', async () => {
    const add = (b: object) =>
      owner.req('POST', '/api/schedule', { doseText: '', usualBy: '', ...b });
    await add({ kind: 'medicine', name: 'Metformin', times: ['08:00'], doseText: '500 mg' });
    await owner.req('POST', '/api/measurements', {
      kind: 'bp',
      systolic: 131,
      diastolic: 82,
      pulse: null,
      takenAt: now().toISOString(),
      note: '',
    });
    await owner.req('PUT', '/api/emergency', {
      version: 0,
      info: {
        dob: '',
        allergies: 'Penicillin',
        conditions: 'Diabetes',
        notes: '',
        contacts: [{ name: 'Dr Khan', role: 'GP', phone: '+92 300 1234567' }],
      },
    });
    const circle = (await getCircle(env.DB))!;
    const read = (n: string) => chartTool(env.DB, circle, n, now().getTime());
    expect((await read('clock')).data).toEqual({ day: 'Sunday, 6 December 2026', time: '5:00 PM' });
    const all = JSON.stringify(
      await Promise.all(['clock', 'today', 'schedule', 'readings', 'emergency_info'].map(read)),
    );
    for (const w of [
      'Metformin',
      '500 mg',
      '8:00 AM',
      '131/82',
      'one thirty-one over eighty-two',
      'Penicillin',
      'Dr Khan',
    ])
      expect(all).toContain(w);
    expect((await read('readings')).lines).toEqual([
      'Blood pressure 131/82: Sunday, 6 December 2026, 5:00 PM',
    ]);
    for (const secret of ['1234567', circle.invite_token, circle.pin_hash, circle.pin_salt])
      expect(all).not.toContain(secret);
    expect((await read('delete_everything')).data).toEqual({ error: 'There is no such tool.' });
  });
});
