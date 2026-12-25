import type { Env } from '../../env';
import type { SpeechItem, Understood } from '../../../shared/speech';

// 017: the two jobs an outside model does. The rest of the app never sees a provider's own format.
export interface AudioIn {
  /** Base64, as the phone sent it. */
  audio: string;
  type: string;
  /** Item names, so the model spells them as the chart does. */
  names: string[];
}
export interface TextIn {
  text: string;
  items: SpeechItem[];
  /** Phase B: names of what can be marked given. */
  tasks: string[];
}
export interface Speech {
  /** Who receives the recording, in the words shown to the family (FR-1702). */
  company: string;
  transcribe(input: AudioIn, env: Env, signal: AbortSignal): Promise<string>;
  understand(input: TextIn, env: Env, signal: AbortSignal): Promise<Understood>;
}

/** The service failed or answered nonsense. The reason is a code: never what was said (NFR-1703). */
export class SpeechFailure extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}
