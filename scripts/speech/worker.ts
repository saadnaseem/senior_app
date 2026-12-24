import type { Env } from '../../src/worker/env';
import { setClock } from '../../src/worker/lib/clock';
import { readSpeech, speechFor } from '../../src/worker/lib/speech';
import type { SpeechItem } from '../../src/shared/speech';

interface Ask {
  audio?: string;
  type?: string;
  text?: string;
  raw?: boolean;
  items: SpeechItem[];
  zone: string;
  now: string;
  /** Try another language model than the app's. */
  model?: string;
}

export default {
  async fetch(req: Request, own: Env): Promise<Response> {
    const q = (await req.json()) as Ask;
    const swap = (m: string, ...rest: unknown[]) =>
      (own.AI!.run as (...a: unknown[]) => unknown)(q.model && !m.includes('whisper') ? q.model : m, ...rest);
    const env = { ...own, AI: { run: swap } as unknown as Ai };
    setClock(() => new Date(q.now));
    const input = q.audio ? { audio: q.audio, type: q.type! } : { text: q.text! };
    // `raw`: what the language model itself said, to see why a phrase missed.
    if (q.raw)
      return Response.json(
        await speechFor(env)!.understand({ text: q.text!, items: q.items }, env, AbortSignal.timeout(15_000)),
      );
    try {
      return Response.json(await readSpeech(env, input, q.items, q.zone));
    } catch (err) {
      return Response.json({ error: String(err) }, { status: 500 });
    }
  },
};
