import type { Env } from '../../env';
import { INSTRUCTIONS, SCHEMA, describe, readAnswer } from './prompt';
import { SpeechFailure, type Speech } from './types';

export const SPEECH_MODEL = '@cf/openai/whisper-large-v3-turbo';
export const LANGUAGE_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';

type Run = (model: string, input: unknown, options?: { signal?: AbortSignal }) => Promise<unknown>;

async function run(env: Env, model: string, input: unknown, signal: AbortSignal) {
  if (!env.AI) throw new SpeechFailure('not_set_up');
  try {
    return await (env.AI.run as unknown as Run).call(env.AI, model, input, { signal });
  } catch (err) {
    // The service's own message can repeat what was said, so only its kind is kept.
    throw new SpeechFailure((err as Error).name === 'TimeoutError' ? 'timeout' : 'service_error');
  }
}

/** 017: Workers AI, on the account that already hosts the chart. No key, nothing stored. */
export const cloudflare: Speech = {
  company: 'Cloudflare',
  async transcribe({ audio, names }, env, signal) {
    const out = (await run(
      env,
      SPEECH_MODEL,
      {
        audio,
        language: 'en',
        vad_filter: true,
        // No numbers here: on a silent recording Whisper can repeat this back as if it was said.
        initial_prompt: `Urine in ml, blood pressure, pulse${names.map((n) => `, ${n}`).join('')}.`,
      },
      signal,
    )) as { text?: unknown };
    if (typeof out?.text !== 'string') throw new SpeechFailure('bad_shape');
    return out.text.trim();
  },
  async understand({ text, items, tasks }, env, signal) {
    const out = (await run(
      env,
      LANGUAGE_MODEL,
      {
        messages: [
          { role: 'system', content: INSTRUCTIONS },
          { role: 'user', content: describe(text, items, tasks) },
        ],
        response_format: { type: 'json_schema', json_schema: SCHEMA },
        max_tokens: 1200,
        temperature: 0,
      },
      signal,
    )) as { response?: unknown };
    return readAnswer(out?.response);
  },
};
