// 019: one conversation. Sound goes phone -> here -> Google and back; this code hears the words, so
// the limits and the danger check do not rest on the model or the phone. Nothing said is logged or
// kept (FR-1940).
import {
  DANGER_WAIT,
  DOWN_RATE,
  QUIET_ASK,
  QUIET_END,
  REASON_LIMIT,
  TALK_MAX,
  TALK_WARN,
  soundsDangerous,
  type EndReason,
  type FromPhone,
  type ToPhone,
} from '../../../shared/companion';
import { setup } from './prompt';

export interface Hooks {
  /** `lines` go on his screen as they are; `data` goes to the model. */
  tool(name: string): Promise<{ data: unknown; lines: string[] }>;
  /** Tells the family; true when it reached at least one of them. */
  alarm(source: 'ai' | 'words', reason: string): Promise<boolean>;
  ended(why: EndReason, seconds: number): void;
}
/** The parts of a WebSocket this uses, so tests can stand in for both ends. */
export interface Line {
  send(data: string | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
}
export interface TalkOptions {
  name: string;
  number: string | null;
  /** FR-1904: this phone's first talk. */
  first: boolean;
}

interface FromGoogle {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data: string } }[] };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls: { id: string; name: string; args?: { reason?: unknown } }[] };
}

const toBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
/** A tenth of a second of sound is 3,200 bytes; anything far over that is not our app. */
const MAX_FRAME = 32_000;

export class Talk {
  private started = 0;
  /** When the sound sent so far will have finished playing. */
  private playEnd = 0;
  private lastHeard = 0;
  private asked = 0;
  private warned = false;
  private closing: { at: number; why: EndReason } | null = null;
  private dangerAt = 0;
  private heard = '';
  private turnOver = false;
  private done = false;
  /** An alarm already went out in this talk's last two minutes. */
  private alarmedAt = 0;

  constructor(
    private phone: Line,
    private google: Line,
    private hooks: Hooks,
    private opts: TalkOptions,
    private now: () => number,
  ) {
    google.send(JSON.stringify(setup(opts.name, opts.number)));
  }

  private tell(m: ToPhone) {
    if (!this.done || m.t === 'end') this.phone.send(JSON.stringify(m));
  }
  private toGoogle(m: object) {
    if (!this.done) this.google.send(JSON.stringify(m));
  }
  /** A line from the app to the model, which answers it aloud. */
  private prompt(text: string) {
    this.toGoogle({ realtimeInput: { text: `[${text}]` } });
  }

  get seconds() {
    return this.started ? Math.round((this.now() - this.started) / 1000) : 0;
  }

  fromPhone(data: string | ArrayBuffer): void {
    if (this.done) return;
    if (typeof data !== 'string') {
      if (!this.started || data.byteLength > MAX_FRAME || data.byteLength % 2) return;
      this.toGoogle({
        realtimeInput: {
          audio: { data: toBase64(new Uint8Array(data)), mimeType: 'audio/pcm;rate=16000' },
        },
      });
      return;
    }
    let m: FromPhone;
    try {
      m = JSON.parse(data) as FromPhone;
    } catch {
      return;
    }
    if (m.t === 'end') this.end('tapped');
    else if (m.t === 'ok') this.safe();
  }

  private safe() {
    if (!this.dangerAt) return;
    this.dangerAt = 0;
    this.lastHeard = this.now();
    this.tell({ t: 'safe' });
    this.prompt('He tapped "I am OK". No alarm was sent. Ask gently how he is.');
  }

  async fromGoogle(text: string): Promise<void> {
    if (this.done) return;
    const m = JSON.parse(text) as FromGoogle;
    if (m.setupComplete) {
      this.started = this.lastHeard = this.playEnd = this.now();
      this.tell({ t: 'ready' });
      this.prompt(
        this.opts.first
          ? 'The talk begins. In simple Urdu, in two short sentences: greet him with "Assalam-o-alaikum", say you are Companion, an AI and not a person, that Google hears what is said, and that you tell his family if he is in danger. Then ask how he is.'
          : 'The talk begins. Greet him with "Assalam-o-alaikum", say you are Companion, his AI, and ask how he is. One short sentence, in Urdu.',
      );
    }
    const c = m.serverContent;
    if (c) {
      if (c.inputTranscription?.text) this.hear(c.inputTranscription.text);
      if (c.interrupted) {
        this.playEnd = this.now();
        this.tell({ t: 'interrupted' });
      }
      for (const p of c.modelTurn?.parts ?? []) {
        if (!p.inlineData) continue;
        const sound = toBytes(p.inlineData.data);
        this.playEnd = Math.max(this.playEnd, this.now()) + (sound.length / 2 / DOWN_RATE) * 1000;
        this.phone.send(sound.buffer as ArrayBuffer);
      }
      if (c.outputTranscription?.text) {
        this.turnOver = true; // he has finished; his next words are a new turn
        this.tell({ t: 'say', text: c.outputTranscription.text });
      }
      if (c.turnComplete) {
        this.tell({ t: 'turn' });
        if (this.closing) this.closing.at = Math.min(this.closing.at, this.playEnd + 300);
      }
    }
    if (m.toolCall) await this.tools(m.toolCall.functionCalls);
  }

  /** The words he said, a few at a time. The turn is checked as a whole. */
  private hear(words: string) {
    if (this.turnOver) this.heard = '';
    this.turnOver = false;
    this.heard = (this.heard + words).slice(-600);
    this.lastHeard = this.now();
    this.asked = 0;
    if (this.closing?.why === 'silent') this.closing = null; // he is there after all
    if (this.dangerAt || this.recentAlarm() || !soundsDangerous(this.heard)) return;
    this.dangerAt = this.now();
    this.tell({ t: 'danger', seconds: DANGER_WAIT });
  }

  private recentAlarm = () => this.alarmedAt > 0 && this.now() - this.alarmedAt < 120_000;

  private async raise(source: 'ai' | 'words', reason: string): Promise<boolean> {
    this.dangerAt = 0;
    this.alarmedAt = this.now();
    const reached = await this.hooks.alarm(source, reason.trim().slice(0, REASON_LIMIT));
    this.tell({ t: 'alarm', reached });
    return reached;
  }

  private async tools(calls: { id: string; name: string; args?: { reason?: unknown } }[]) {
    this.tell({ t: 'thinking' });
    const functionResponses = await Promise.all(
      calls.map(async ({ id, name, args }) => {
        let result: unknown;
        try {
          if (name === 'raise_alarm') {
            const ok = await this.raise('ai', String(args?.reason ?? '') || this.heard);
            result = ok
              ? {
                  reached_family: true,
                  say_first: `Call ${this.opts.number ?? 'the emergency number'} now.`,
                  not_known: 'whether anyone has seen it or is coming',
                }
              : { reached_family: false, say: 'I could not reach them. Please call.' };
          } else {
            const answer = await this.hooks.tool(name);
            result = answer.data;
            if (answer.lines.length) this.tell({ t: 'chart', lines: answer.lines });
          }
        } catch (err) {
          console.error(
            JSON.stringify({ event: 'companion_tool', name, message: (err as Error).message }),
          );
          result = { error: 'The chart could not be read right now. Say so.' };
        }
        return { id, name, response: { result } };
      }),
    );
    this.toGoogle({ toolResponse: { functionResponses } });
  }

  /** FR-1934: someone tapped I'm on it. */
  answered(by: string) {
    this.tell({ t: 'answered', by });
    this.prompt(`${by} has seen the alarm and is on it. Tell him now, in his language.`);
  }
  /** Get help was tapped during the talk. */
  helped(reached: boolean) {
    this.dangerAt = 0;
    this.alarmedAt = this.now();
    this.prompt(
      reached
        ? 'He tapped Get help and his family has been told. Tell him so, tell him to call the emergency number if it is urgent, and stay with him.'
        : 'He tapped Get help but no family phone could be reached. Tell him to call the number on his screen now.',
    );
  }

  /** Every second: danger, silence and the longest talk. */
  tick(): void {
    if (this.done || !this.started) return;
    const t = this.now();
    if (this.dangerAt && t - this.dangerAt >= DANGER_WAIT * 1000) {
      const said = this.heard;
      void this.raise('words', said).then((reached) =>
        this.prompt(
          reached
            ? 'He may be in danger and did not answer, so his family has been told. Tell him so, and to call the emergency number if it is urgent.'
            : 'He may be in danger, and no family phone could be reached. Tell him to call the number on his screen now.',
        ),
      );
      return;
    }
    if (this.closing) {
      if (t >= this.closing.at) this.end(this.closing.why);
      return;
    }
    if (this.seconds >= TALK_MAX) return this.goodbye('limit', 'The time is up.');
    if (!this.warned && this.seconds >= TALK_WARN) {
      this.warned = true;
      this.prompt('Two minutes are left in this talk. Tell him kindly; he can start another.');
    }
    // Quiet counts from the last thing heard or said, whichever is later.
    const quiet = (t - Math.max(this.lastHeard, this.asked ? 0 : this.playEnd)) / 1000;
    if (!this.asked && quiet >= QUIET_ASK) {
      this.asked = t;
      this.prompt('He has been quiet for a minute. Ask only: "Are you still there?"');
    } else if (this.asked && t - this.asked >= QUIET_END * 1000)
      this.goodbye('silent', 'He did not answer.');
  }

  private goodbye(why: EndReason, because: string) {
    this.closing = { at: this.now() + 12_000, why };
    this.prompt(`${because} Say one short, warm goodbye. The talk then ends.`);
  }

  end(why: EndReason): void {
    if (this.done) return;
    this.done = true;
    const seconds = this.seconds;
    for (const go of [
      () => this.tell({ t: 'end', why }),
      () => this.phone.close(1000, why),
      () => this.google.close(1000, 'bye'),
    ])
      try {
        go();
      } catch {
        // That side is gone already.
      }
    // A danger phrase still waiting for its answer is not dropped with the call (FR-1931).
    if (this.dangerAt) void this.hooks.alarm('words', this.heard.slice(0, REASON_LIMIT));
    this.hooks.ended(why, seconds);
  }
}
