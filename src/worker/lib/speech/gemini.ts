import type { Env } from '../../env';
import { OutboundTimeout, outbound } from '../outbound';
import { INSTRUCTIONS, SCHEMA, describe, readAnswer } from './prompt';
import { SpeechFailure, type Speech } from './types';

// The models khanaApp uses.
const SPEECH_MODEL = 'gemini-transcribe-1';
const LANGUAGE_MODEL = 'gemini-3.5-flash-lite';
const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

/** Slow at busy times: with the usual 5 seconds good recordings were thrown away (FR-1715). */
const ONE_TRY_MS = 10_000;

interface Interaction {
  status?: string;
  steps?: { type: string; content?: { type: string; text?: string }[] }[];
}

async function interact(env: Env, body: object, signal: AbortSignal): Promise<string> {
  let res: Response;
  try {
    res = await outbound(
      URL,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
        body: JSON.stringify({ ...body, store: false }), // Google keeps no copy in its history.
        signal,
      },
      ONE_TRY_MS,
    );
  } catch (err) {
    throw new SpeechFailure(err instanceof OutboundTimeout ? 'slow' : 'unreachable');
  }
  if (!res.ok) throw new SpeechFailure(`http_${res.status}`);
  const reply = (await res.json().catch(() => null)) as Interaction | null;
  if (reply?.status !== 'completed') throw new SpeechFailure('not_finished');
  return (reply.steps ?? [])
    .filter((s) => s.type === 'model_output')
    .flatMap((s) => s.content ?? [])
    .map((c) => (c.type === 'text' ? (c.text ?? '') : ''))
    .join('')
    .trim();
}

/** 017: used instead of Cloudflare when GEMINI_API_KEY is set. After khanaApp's provider. */
export const gemini: Speech = {
  company: 'Google',
  transcribe: ({ audio, type, names }, env, signal) =>
    interact(
      env,
      {
        model: SPEECH_MODEL,
        // iPhone records MP4 audio. Gemini lists that container under its other name, M4A.
        input: [
          {
            type: 'audio',
            data: audio,
            mime_type: type.includes('webm') ? 'audio/webm' : 'audio/m4a',
          },
        ],
        generation_config: {
          transcription_config: {
            custom_vocabulary: ['urine', 'systolic', 'diastolic', 'mL', ...names],
          },
        },
      },
      signal,
    ),
  understand: async ({ text, items, tasks }, env, signal) =>
    readAnswer(
      await interact(
        env,
        {
          model: LANGUAGE_MODEL,
          system_instruction: INSTRUCTIONS,
          input: describe(text, items, tasks),
          generation_config: { thinking_level: 'low' },
          response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA },
        },
        signal,
      ),
    ),
};
