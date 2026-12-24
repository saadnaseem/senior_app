import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { now } from '../../src/worker/lib/clock';
import { setOutbound } from '../../src/worker/lib/outbound';
import { PER_MEMBER_HOUR } from '../../src/worker/routes/speech';
import { DAY, MIN, Phone, freezeClock, joinAs, setupCircle } from './helpers';

const AUDIO = { audio: 'AAAA', type: 'audio/mp4' };
const blank = { item: '', amount: '', unit: '', top: '', bottom: '', pulse: '', time: '' };
const SAID = 'Urine 100 ml and blood pressure 130 over 85';
const ANSWER = {
  readings: [
    { ...blank, kind: 'urine', amount: '100', unit: 'ml' },
    { ...blank, kind: 'bp', top: '130', bottom: '85' },
  ],
  notSaved: [],
};

/** Stands in for Workers AI: what it hears, what it makes of it, and every call it got. */
function ai(said: string, answer: unknown) {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const run = async (model: string, input: Record<string, unknown>) => {
    calls.push({ model, input });
    return model.includes('whisper')
      ? { text: said }
      : { response: typeof answer === 'function' ? answer() : answer };
  };
  return { calls, AI: { run } as unknown as Ai };
}
const count = async (table: string) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const entry = (volumeMl = 100) => ({
  kind: 'urine',
  volumeMl,
  takenAt: '2026-12-06T12:00:00.000Z',
});

describe('017 Speak', () => {
  let owner: Phone;
  let token: string;
  let tick: (ms: number) => void;
  const use = (said = SAID, answer: unknown = ANSWER) => {
    const fake = ai(said, answer);
    owner.env = { ...env, AI: fake.AI };
    return fake.calls;
  };
  beforeEach(async () => {
    tick = freezeClock();
    ({ owner, token } = await setupCircle());
    use();
    await owner.req('POST', '/api/circle/speech', { on: true });
  });
  afterEach(() => vi.restoreAllMocks());

  it('FR-1701: off until an admin turns it on, and refused while off', async () => {
    const member = new Phone('203.0.113.9');
    await joinAs(member, token, { newName: 'Ayesha' });
    member.env = owner.env;
    expect((await member.req('POST', '/api/circle/speech', { on: false })).status).toBe(403);
    expect((await owner.req('GET', '/api/me')).body.circle.speech).toEqual({
      on: true,
      company: 'Cloudflare',
    });
    await owner.req('POST', '/api/circle/speech', { on: false });
    for (const path of ['read', 'save']) {
      const r = await member.req('POST', `/api/speech/${path}`, AUDIO);
      expect([r.status, r.body.error.code]).toEqual([403, 'speech_off']);
    }
  });

  it('FR-1701: a new chart has it off', async () => {
    expect(
      await env.DB.prepare(
        "SELECT dflt_value AS d FROM pragma_table_info('circle') WHERE name = 'speech_enabled'",
      ).first(),
    ).toEqual({ d: '0' });
  });

  it('FR-1720, FR-1731: reading gives cards and saves nothing', async () => {
    const r = await owner.req('POST', '/api/speech/read', AUDIO);
    expect(r.status).toBe(200);
    expect(r.body.heard).toBe(SAID);
    expect(r.body.drafts).toMatchObject([
      { kind: 'urine', volumeMl: 100, takenAt: '2026-12-06T12:00:00.000Z' },
      { kind: 'bp', systolic: 130, diastolic: 85, pulse: null },
    ]);
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1721: the model gets the words and item names, and nothing else from the chart', async () => {
    await owner.req('POST', '/api/schedule', {
      kind: 'custom',
      name: 'Weight',
      unit: 'kg',
      times: [],
    });
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 777 });
    const calls = use();
    await owner.req('POST', '/api/speech/read', AUDIO);
    const sent = JSON.stringify(calls);
    expect(sent).toContain('Weight (kg)');
    for (const secret of ['Omar', 'Dad', '777']) expect(sent).not.toContain(secret);
    expect(sent).not.toContain('tools');
  });

  it('FR-1716: typed words are read with no recording sent', async () => {
    const calls = use();
    const r = await owner.req('POST', '/api/speech/read', { text: SAID });
    expect(r.body.drafts).toHaveLength(2);
    expect(calls.some((c) => c.model.includes('whisper'))).toBe(false);
  });

  it('FR-1713: refused before any model is called', async () => {
    const calls = use();
    const stranger = new Phone('203.0.113.7');
    stranger.env = owner.env;
    expect((await stranger.req('POST', '/api/speech/read', AUDIO)).status).toBe(401);
    expect(
      (await owner.req('POST', '/api/speech/read', { ...AUDIO, type: 'text/html' })).status,
    ).toBe(415);
    const big = await owner.req('POST', '/api/speech/read', {
      ...AUDIO,
      audio: 'A'.repeat(2_900_000),
    });
    expect(big.status).toBe(413);
    expect((await owner.req('POST', '/api/speech/read', { ...AUDIO, audio: '<>' })).status).toBe(
      400,
    );
    expect(calls).toHaveLength(0);
  });

  it('FR-1715, NFR-1703: a failure saves nothing, and what was said is never logged', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    use('Secret words 100', 'not json');
    const r = await owner.req('POST', '/api/speech/read', AUDIO);
    expect([r.status, r.body.error.code]).toEqual([502, 'speech_failed']);
    expect(log.mock.calls).toEqual([['{"event":"speech_failed","reason":"not_json"}']]);
    expect(await count('measurement')).toBe(0);
  });

  it('FR-1715: an odd answer is asked for once more', async () => {
    let n = 0;
    use(SAID, () => (n++ ? ANSWER : 'not json'));
    expect((await owner.req('POST', '/api/speech/read', AUDIO)).body.drafts).toHaveLength(2);
  });

  it('FR-1733, FR-1735: Save writes all of them once, by voice', async () => {
    const save = {
      requestId: 'request-0001',
      entries: [
        entry(),
        { kind: 'bp', systolic: 130, diastolic: 85, pulse: null, takenAt: entry().takenAt },
      ],
    };
    expect((await owner.req('POST', '/api/speech/save', save)).status).toBe(201);
    expect((await owner.req('POST', '/api/speech/save', save)).status).toBe(200);
    const today = (await owner.req('GET', '/api/today')).body;
    expect(today.measurements ?? today).toMatchObject({
      urine: [{ volumeMl: 100, by: 'Omar, by voice' }],
      bp: [{ systolic: 130, by: 'Omar, by voice' }],
      urineTotalMl: 100,
    });
    const day = await owner.req('GET', '/api/history/2026-12-06');
    expect(day.text).toContain('Omar, by voice');
    expect((await owner.req('GET', '/api/history/activity')).text).toContain('Omar, by voice');
  });

  it('FR-1733: one bad reading saves none, and says which', async () => {
    const r = await owner.req('POST', '/api/speech/save', {
      requestId: 'request-0002',
      entries: [entry(), entry(9000)],
    });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatchObject({
      index: 1,
      message: 'Amount in mL: whole numbers, 1 to 2,000.',
    });
    expect(await count('measurement')).toBe(0);
    // Fixed on the check screen and saved with the same id.
    const ok = await owner.req('POST', '/api/speech/save', {
      requestId: 'request-0002',
      entries: [entry()],
    });
    expect(ok.status).toBe(201);
  });

  it('FR-1736: a number is never saved under a unit its card did not show', async () => {
    const weight = { name: 'Weight', times: [] };
    const item = (
      await owner.req('POST', '/api/schedule', {
        ...weight,
        kind: 'custom',
        unit: 'lb',
        range: [50, 500],
      })
    ).body;
    const takenAt = '2026-12-06T12:00:00.000Z';
    tick(DAY);
    const edit = await owner.req('PUT', `/api/schedule/${item.id}`, {
      ...weight,
      version: item.version,
      unit: 'kg',
      range: [20, 300],
    });
    expect(edit.status).toBe(200);
    const save = (value: number, unit: string) =>
      owner.req('POST', '/api/speech/save', {
        requestId: 'unit-changed-1',
        entries: [
          { ...entry(), takenAt },
          { kind: 'custom', itemId: item.id, value, unit, takenAt },
        ],
      });
    const r = await save(72, 'kg');
    expect(r.status).toBe(409);
    expect(r.body.error).toMatchObject({
      code: 'unit_changed',
      index: 1,
      unit: 'lb',
      range: [50, 500],
    });
    expect([await count('measurement'), await count('custom_entry')]).toEqual([0, 0]);
    expect((await save(159, 'lb')).status).toBe(201);
    expect(await env.DB.prepare('SELECT value, unit, via FROM custom_entry').first()).toEqual({
      value: 159,
      unit: 'lb',
      via: 'voice',
    });
  });

  it('FR-1725: a time that has not happened is refused', async () => {
    const r = await owner.req('POST', '/api/speech/save', {
      requestId: 'request-0003',
      entries: [{ ...entry(), takenAt: '2026-12-06T13:00:00.000Z' }],
    });
    expect(r.status).toBe(400);
  });

  it('FR-1734: the same amount logged minutes ago is pointed out', async () => {
    await owner.req('POST', '/api/measurements', { kind: 'urine', volumeMl: 100 });
    tick(5 * MIN);
    const r = await owner.req('POST', '/api/speech/read', AUDIO);
    expect(r.body.drafts[0].same).toEqual({ by: 'Omar', at: '2026-12-06T12:00:00.000Z' });
    expect(r.body.drafts[1].same).toBeUndefined();
    tick(6 * MIN);
    expect(
      (await owner.req('POST', '/api/speech/read', AUDIO)).body.drafts[0].same,
    ).toBeUndefined();
  });

  it('NFR-1704: stops at the hourly cap, and works again an hour later', async () => {
    for (let i = 0; i < PER_MEMBER_HOUR; i++)
      await owner.req('POST', '/api/speech/read', { text: SAID });
    const calls = use();
    const r = await owner.req('POST', '/api/speech/read', { text: SAID });
    expect([r.status, r.body.error.code, calls.length]).toEqual([429, 'speech_limit', 0]);
    tick(61 * MIN);
    expect((await owner.req('POST', '/api/speech/read', { text: SAID })).status).toBe(200);
  });

  it('NFR-1703: neither the recording nor the words are in the database', async () => {
    await owner.req('POST', '/api/speech/read', { ...AUDIO, audio: 'QUJDREVGRw==' });
    const { results } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name NOT LIKE '\\_%' ESCAPE '\\'",
    ).all<{ name: string }>();
    const all = await Promise.all(
      results.map((t) => env.DB.prepare(`SELECT * FROM "${t.name}"`).all()),
    );
    const text = JSON.stringify(all.map((a) => a.results));
    expect(text).not.toContain('QUJDREVGRw');
    expect(text).not.toContain('blood pressure 130 over 85');
  });

  it('FR-1702: with a Google key the recording goes to Google, not kept, and the screen says Google', async () => {
    const calls = use();
    owner.env = { ...owner.env, GEMINI_API_KEY: 'test-key' };
    const sent: { url: string; body: Record<string, unknown>; key: string | null }[] = [];
    setOutbound(async (url, init) => {
      const body = JSON.parse(String(init!.body));
      sent.push({ url, body, key: new Headers(init!.headers).get('x-goog-api-key') });
      const text = body.model.includes('transcribe') ? SAID : JSON.stringify(ANSWER);
      return Response.json({
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
      });
    });
    expect((await owner.req('GET', '/api/me')).body.circle.speech.company).toBe('Google');
    expect((await owner.req('POST', '/api/speech/read', AUDIO)).body.drafts).toHaveLength(2);
    expect(sent.map((s) => [s.key, s.body.store])).toEqual([
      ['test-key', false],
      ['test-key', false],
    ]);
    expect(sent.every((s) => !s.url.includes('test-key'))).toBe(true);
    expect(calls).toHaveLength(0);
  });

  it('FR-1715: a busy company is asked up to three times, then it says so', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    owner.env = { ...owner.env, GEMINI_API_KEY: 'test-key' };
    let busy = 2;
    let asked = 0;
    setOutbound(async (_url, init) => {
      asked++;
      if (busy-- > 0) return new Response('busy', { status: 503 });
      const { model } = JSON.parse(String(init!.body)) as { model: string };
      const text = model.includes('transcribe') ? SAID : JSON.stringify(ANSWER);
      return Response.json({
        status: 'completed',
        steps: [{ type: 'model_output', content: [{ type: 'text', text }] }],
      });
    });
    expect((await owner.req('POST', '/api/speech/read', AUDIO)).body.drafts).toHaveLength(2);
    expect(asked).toBe(4); // two refused, then the recording and the words
    asked = 0;
    busy = 99;
    expect((await owner.req('POST', '/api/speech/read', AUDIO)).status).toBe(502);
    expect(asked).toBe(3);
    expect(log.mock.calls).toEqual([['{"event":"speech_failed","reason":"http_503"}']]);
  }, 15_000);

  it('FR-1735: spoken readings reach History and Trends, on their own day', async () => {
    use();
    const takenAt = new Date(now().getTime() - 60_000).toISOString();
    const r = await owner.req('POST', '/api/speech/save', {
      requestId: crypto.randomUUID(),
      entries: [
        { kind: 'urine', volumeMl: 137, takenAt },
        { kind: 'bp', systolic: 131, diastolic: 83, pulse: null, takenAt },
      ],
    });
    expect(r.status).toBe(201);
    const history = (await owner.req('GET', '/api/history')).body;
    expect(history.days[0]).toMatchObject({ urineTotalMl: 137 });
    const trends = (await owner.req('GET', '/api/trends?days=7')).body;
    expect(trends.bp).toMatchObject([{ systolic: 131, diastolic: 83, takenAt }]);
    expect(trends.days.at(-1)).toMatchObject({ date: history.days[0].date, urineTotalMl: 137 });
  });
});
