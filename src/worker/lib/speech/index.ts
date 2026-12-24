import { numbersIn, toDrafts, type SpeechItem, type SpeechRead } from '../../../shared/speech';
import type { Env } from '../../env';
import { now } from '../clock';
import { cloudflare } from './cloudflare';
import { gemini } from './gemini';
import { SpeechFailure, type Speech } from './types';

/** Google when its key is set, else Cloudflare; null when neither is there. */
export const speechFor = (env: Env): Speech | null =>
  env.GEMINI_API_KEY ? gemini : env.AI ? cloudflare : null;

/** FR-1715: speech to readings, all of it. */
const TIMEOUT_MS = 25_000;
/** Waits before the second and third try when the company is busy: at once is refused again. */
const BUSY_WAIT_MS = [1_000, 2_500];

/** One more try for a passing fault, two when the company is busy, while there is time. */
async function again<T>(job: () => Promise<T>, signal: AbortSignal, tried = 0): Promise<T> {
  try {
    return await job();
  } catch (err) {
    const reason = err instanceof SpeechFailure ? err.reason : '';
    if (
      signal.aborted ||
      !/^(service_error|unreachable|slow|not_json|bad_shape|not_finished|http_(429|5\d\d))$/.test(
        reason,
      )
    )
      throw err;
    const busy = reason.startsWith('http_');
    if (tried >= (busy ? BUSY_WAIT_MS.length : 1)) throw err;
    if (busy) await new Promise((r) => setTimeout(r, BUSY_WAIT_MS[tried]));
    return again(job, signal, tried + 1);
  }
}

/** The words heard and the cards to check. Nothing here stores or logs either (NFR-1703). */
export async function readSpeech(
  env: Env,
  input: { audio: string; type: string } | { text: string },
  items: SpeechItem[],
  zone: string,
): Promise<SpeechRead> {
  const speech = speechFor(env);
  if (!speech) throw new SpeechFailure('not_set_up');
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(new SpeechFailure('timeout'))),
  );
  late.catch(() => {});
  const work = async (): Promise<SpeechRead> => {
    const names = items.map((i) => i.name);
    const heard =
      'text' in input
        ? input.text
        : await again(() => speech.transcribe({ ...input, names }, env, signal), signal);
    if (!heard) return { heard, drafts: [], notSaved: [] };
    const understand = () => speech.understand({ text: heard, items }, env, signal);
    let understood = await again(understand, signal);
    // A model now and then answers with nothing at all for a sentence full of numbers: ask again.
    if (!understood.readings.length && !understood.notSaved.length && numbersIn(heard).length)
      understood = await again(understand, signal);
    return { heard, ...toDrafts(heard, understood, items, zone, now().getTime()) };
  };
  return Promise.race([work(), late]);
}
