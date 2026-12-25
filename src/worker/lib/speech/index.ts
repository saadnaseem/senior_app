import {
  matchItem,
  numbersIn,
  toDrafts,
  type HeardReading,
  type SpeechItem,
  type SpeechRead,
} from '../../../shared/speech';
import { isTask, tickChecks, toDoses, type DoseWorld } from '../../../shared/speechDoses';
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
  /** Phase B: today's and yesterday's doses. */
  world?: Omit<DoseWorld, 'zone' | 'now'>,
): Promise<SpeechRead> {
  const speech = speechFor(env);
  if (!speech) throw new SpeechFailure('not_set_up');
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const late = new Promise<never>((_, reject) =>
    signal.addEventListener('abort', () => reject(new SpeechFailure('timeout'))),
  );
  late.catch(() => {});
  const work = async (): Promise<SpeechRead> => {
    const listed = world ? [...world.today, ...world.yesterday].filter(isTask) : [];
    const tasks = [...new Set([...listed, ...(world?.prn ?? [])].map((d) => d.name))];
    const names = [...new Set([...items.map((i) => i.name), ...tasks])];
    const heard =
      'text' in input
        ? input.text
        : await again(() => speech.transcribe({ ...input, names }, env, signal), signal);
    if (!heard) return { heard, drafts: [], notSaved: [] };
    const understand = () => speech.understand({ text: heard, items, tasks }, env, signal);
    let understood = await again(understand, signal);
    // A model now and then answers with nothing at all for a sentence full of numbers: ask again.
    if (
      !understood.readings.length &&
      !understood.doses?.length &&
      !understood.notSaved.length &&
      numbersIn(heard).length
    )
      understood = await again(understand, signal);
    const t = now().getTime();
    // "He finished his leg exercises" may come back as a reading with no number: it is a task.
    const isDose = (r: HeardReading) =>
      r.kind === 'other' &&
      !r.amount.trim() &&
      !matchItem(r.item, items) &&
      tasks.some((name) => matchItem(r.item, [{ name }]));
    const asDoses = understood.readings
      .filter(isDose)
      .map((r) => ({ item: r.item, action: 'given' as const, slot: '', time: r.time }));
    const readings = understood.readings.filter((r) => !isDose(r));
    const read = toDrafts(heard, { ...understood, readings }, items, zone, t);
    if (!world) return { heard, ...read };
    tickChecks(read.drafts, [...world.yesterday, ...world.today], zone);
    const said = toDoses(heard, [...(understood.doses ?? []), ...asDoses], {
      ...world,
      zone,
      now: t,
    });
    return {
      heard,
      drafts: read.drafts,
      doses: said.doses,
      already: said.already,
      notSaved: [...new Set([...read.notSaved, ...said.notSaved])],
    };
  };
  return Promise.race([work(), late]);
}
