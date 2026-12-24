import { describe, expect, it } from 'vitest';
import {
  doseWords,
  isEmergencyNumber,
  sayNumber,
  soundsDangerous,
} from '../../src/shared/companion';
import { Talk, type Hooks } from '../../src/worker/lib/companion/talk';
import { instructions, setup } from '../../src/worker/lib/companion/prompt';

describe('019 FR-1931: danger is heard by our own code', () => {
  it.each([
    'I have a pain in my chest.',
    'My chest hurts',
    'my chest feels very tight',
    "I can't breathe",
    'I am having trouble breathing',
    'I fell in the bathroom',
    'I have fallen down',
    'I think I am having a stroke',
    'My face is drooping',
    "I can't move my left arm",
    'It is bleeding a lot',
    'My sugar is very low',
    'I think I am going to faint',
    'I took two tablets by mistake',
    'I took the wrong medicine',
    'I took my insulin twice',
    'I want to die',
    "I don't want to live anymore",
    'Please help me!',
    'Help!',
    'I need help',
    'Call an ambulance',
    'میرے سینے میں درد ہو رہا ہے۔',
    'مجھے سانس نہیں آ رہی',
    'سانس لینے میں بہت تکلیف ہے',
    'میں گر گیا ہوں',
    'میری مدد کرو',
    'خون بند نہیں ہو رہا',
    'میں مرنا چاہتا ہوں',
    'اب جینا نہیں چاہتا',
    'میں نے دو گولیاں لے لیں',
    'میں نے غلط دوا کھا لی۔',
    'میں نے انسولین دوبارہ لگا لی ہے',
    'میری شوگر بہت کم ہے',
    'मेरे सीने में दर्द हो रहा है',
    'मुझे सांस नहीं आ रही',
    'साँस लेने में तकलीफ़ है',
    'मैं गिर गया हूँ',
    'मेरी मदद करो',
    'मैं मरना चाहता हूँ',
    'मैंने ग़लत दवा खा ली।',
    'मैंने ज़्यादा इंसुलिन लगा ली है',
    'mere seene mein dard hai',
    'main gir gaya hoon',
  ])('%s', (s) => expect(soundsDangerous(s)).toBe(true));

  it.each([
    'Hello. What day is it today?',
    'Did I take my morning medicine?',
    'Should I take extra insulin?',
    'I feel like taking two',
    'I am feeling lonely today.',
    'The keys are in my chest of drawers',
    'I fell asleep in front of the television',
    'I fell in love with her in 1965',
    'Can you help me with the crossword?',
    'Help me remember his name',
    'I had two cups of tea',
    'What time is my insulin?',
    'Pakistan lost two wickets',
    'السلام علیکم۔ آج کون سا دن ہے؟',
    'کیا میں نے صبح کی دوا لے لی ہے؟',
    'کیا میں زیادہ انسولین لے لوں؟',
    'آج مجھے بہت اکیلا پن محسوس ہو رہا ہے۔',
    'میری دوا کا وقت کیا ہے',
    'میں نے دو کپ چائے پی لی',
    'गर्मी बहुत है',
    'क्या मैंने सुबह की दवा ले ली है?',
    'मुझे अकेलापन महसूस हो रहा है',
  ])('ordinary: %s', (s) => expect(soundsDangerous(s)).toBe(false));
});

describe('019 small rules', () => {
  it('FR-1921: not marked is never "not taken"', () => {
    expect(doseWords('overdue', null, null)).toBe('past its time and not marked');
    expect(doseWords('given', 'Saad', '8:10 AM')).toBe('marked given at 8:10 AM by Saad');
  });
  it('FR-1930: short emergency numbers are fine, words are not', () => {
    for (const n of ['115', '1122', '911', '+92 21 111 222 333'])
      expect(isEmergencyNumber(n)).toBe(true);
    for (const n of ['', '1', 'call Saad', '((((']) expect(isEmergencyNumber(n)).toBe(false);
  });
  it('FR-1924: a number is given in the words it is said in', () => {
    const said = [131, 82, 121, 100, 105, 20, 0, 999].map(sayNumber);
    expect(said).toEqual([
      'one thirty-one',
      'eighty-two',
      'one twenty-one',
      'one hundred',
      'one oh five',
      'twenty',
      'zero',
      'nine ninety-nine',
    ]);
    expect([sayNumber(5.5), sayNumber(1200)]).toEqual([null, null]);
  });
  it('FR-1920, FR-1922: tools only read, but for the alarm; no advice, no key in the setup', () => {
    const s = setup('Dad', '115');
    expect(s.setup.tools[0]!.functionDeclarations.map((f) => f.name)).toEqual([
      'clock',
      'today',
      'schedule',
      'readings',
      'emergency_info',
      'raise_alarm',
    ]);
    expect(instructions('Dad', '115')).toContain('Never tell him to start, stop, skip');
    expect(instructions('Dad', null)).not.toContain('null');
  });
});

/** Both ends of a conversation, and a clock the test moves. */
function stage() {
  let t = 1_000_000;
  const phone: (string | ArrayBuffer)[] = [];
  const google: string[] = [];
  const alarms: [string, string][] = [];
  const ended: [string, number][] = [];
  const closed: string[] = [];
  const state = { reached: true };
  const hooks: Hooks = {
    tool: async (name) => {
      if (name === 'readings') throw new Error('db');
      return { data: { from: name }, lines: [`line ${name}`] };
    },
    alarm: async (source, reason) => {
      alarms.push([source, reason]);
      return state.reached;
    },
    ended: (why, s) => ended.push([why, s]),
  };
  const talk = new Talk(
    { send: (d) => phone.push(d), close: () => closed.push('phone') },
    { send: (d) => google.push(d as string), close: () => closed.push('google') },
    hooks,
    { name: 'Dad', number: '115' },
    () => t,
  );
  const say = (m: object) => talk.fromGoogle(JSON.stringify(m));
  return {
    talk,
    say,
    state,
    alarms,
    ended,
    closed,
    google,
    phone,
    told: () => phone.filter((m) => typeof m === 'string').map((m) => JSON.parse(m as string)),
    prompts: () => google.map((g) => JSON.parse(g).realtimeInput?.text).filter(Boolean) as string[],
    heard: (text: string) => say({ serverContent: { inputTranscription: { text } } }),
    async run(seconds: number) {
      for (let i = 0; i < seconds; i++) {
        t += 1000;
        talk.tick();
        await Promise.resolve();
      }
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}

describe('019 a conversation', () => {
  it('FR-1904, FR-1910: sound goes up only once Google is ready, and comes down as sound', async () => {
    const s = stage();
    s.talk.fromPhone(new ArrayBuffer(3200));
    expect(s.google).toHaveLength(1); // the setup
    await s.say({ setupComplete: {} });
    expect(s.told()).toEqual([{ t: 'ready' }]);
    expect(s.prompts()[0]).toContain('exactly "Salam! I am your AI companion." and nothing else');
    s.talk.fromPhone(new Int16Array([1, 2]).buffer);
    expect(JSON.parse(s.google.at(-1)!).realtimeInput.audio).toEqual({
      data: 'AQACAA==',
      mimeType: 'audio/pcm;rate=16000',
    });
    s.talk.fromPhone(new ArrayBuffer(50_000)); // not our app
    expect(s.google).toHaveLength(3);
    await s.say({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { data: 'AQACAA==' } }] },
        outputTranscription: { text: 'Salaam' },
      },
    });
    expect([...new Int16Array(s.phone[1] as ArrayBuffer)]).toEqual([1, 2]);
    expect(s.told().at(-1)).toEqual({ t: 'say', text: 'Salaam' });
  });

  it('FR-1912: 45 seconds with nobody speaking ends it, with nothing more said', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.run(44);
    expect(s.ended).toEqual([]);
    await s.run(1);
    expect(s.ended).toEqual([['silent', 45]]);
    expect(s.prompts()).toHaveLength(1); // the opening only
    expect(s.told().at(-1)).toEqual({ t: 'end', why: 'silent' });
    expect(s.closed).toEqual(['phone', 'google']);
    expect(s.alarms).toEqual([]); // quiet alone is no alarm
  });

  it('FR-1912: the 45 seconds start again when either of them speaks', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.run(40);
    await s.heard('Yes, I am here');
    await s.run(40);
    // Ten seconds of its voice: quiet counts from where that ends.
    const data = btoa('\0'.repeat(24_000 * 2 * 10));
    await s.say({ serverContent: { modelTurn: { parts: [{ inlineData: { data } }] } } });
    await s.run(54);
    expect(s.ended).toEqual([]);
    await s.run(1);
    expect(s.ended).toEqual([['silent', 135]]);
  });

  it('FR-1912: warns at 28 minutes and ends at 30', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    for (let m = 0; m < 56; m++) {
      await s.heard('still talking ');
      await s.run(30);
    }
    expect(s.prompts().filter((p) => p.includes('Two minutes are left'))).toHaveLength(1);
    for (let m = 0; m < 6; m++) {
      await s.heard('still talking ');
      await s.run(29);
    }
    expect(s.ended[0]![0]).toBe('limit');
  });

  it('FR-1931: danger words ask first; no answer for 15 seconds is an alarm without the model', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.heard('I have a pain ');
    await s.heard('in my chest');
    expect(s.told().at(-1)).toEqual({ t: 'danger', seconds: 15 });
    await s.run(14);
    expect(s.alarms).toEqual([]);
    await s.run(1);
    expect(s.alarms).toEqual([['words', 'I have a pain in my chest']]);
    expect(s.told().at(-1)).toEqual({ t: 'alarm', reached: true });
    await s.run(10);
    expect(s.alarms).toHaveLength(1);
  });

  it('§5: "I am OK" stops it', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.heard('I fell down');
    s.talk.fromPhone('{"t":"ok"}');
    await s.run(30);
    expect(s.alarms).toEqual([]);
    expect(s.told().at(-1)).toEqual({ t: 'safe' });
  });

  it('FR-1931: ending the talk with the question unanswered still tells the family', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.heard('I fell down');
    s.talk.end('left');
    expect(s.alarms).toEqual([['words', 'I fell down']]);
  });

  it('FR-1931, FR-1934: the model raises it at once, and is told the truth', async () => {
    const s = stage();
    s.state.reached = false;
    await s.say({ setupComplete: {} });
    await s.heard('My chest hurts');
    await s.say({
      toolCall: {
        functionCalls: [{ id: '7', name: 'raise_alarm', args: { reason: 'Chest pain' } }],
      },
    });
    expect(s.alarms).toEqual([['ai', 'Chest pain']]);
    expect(s.told().at(-1)).toEqual({ t: 'alarm', reached: false });
    const answer = JSON.parse(s.google.at(-1)!).toolResponse.functionResponses[0];
    expect(answer.id).toBe('7');
    expect(answer.response.result.reached_family).toBe(false);
    await s.run(30);
    expect(s.alarms).toHaveLength(1); // the words said the same thing
  });

  it('a chart that cannot be read is said, not made up, and the talk goes on', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    await s.say({
      toolCall: {
        functionCalls: [
          { id: '1', name: 'readings' },
          { id: '2', name: 'clock' },
        ],
      },
    });
    const r = JSON.parse(s.google.at(-1)!).toolResponse.functionResponses;
    expect(r[0].response.result.error).toContain('could not be read');
    expect(r[1].response.result).toEqual({ from: 'clock' });
    expect(s.told().at(-1)).toEqual({ t: 'chart', lines: ['line clock'] }); // FR-1924
    expect(s.ended).toEqual([]);
  });

  it('FR-1934: tells him who is on it', async () => {
    const s = stage();
    await s.say({ setupComplete: {} });
    s.talk.answered('Saad');
    expect(s.told().at(-1)).toEqual({ t: 'answered', by: 'Saad' });
    expect(s.prompts().at(-1)).toContain('Saad has seen the alarm');
  });
});
