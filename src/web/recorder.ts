// 017 FR-1710 to FR-1712: one recording at a time, in the phone's own format. After khanaApp's
// recorder, which is proven on iPhones: MP4 first (all Safari makes), pieces every second.
import { MAX_SECONDS } from '../shared/speech';

const TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

export interface Recorded {
  audio: Blob;
  seconds: number;
  /** A call, the lock screen or another app ended it (FR-1712). */
  cut: boolean;
}
export interface Recorder {
  /** Loudness now, 0 to 1. */
  level(): number;
  seconds(): number;
  stop(): Promise<Recorded>;
  cancel(): void;
}

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Starts listening. Rejects with the browser's own error when the microphone is refused or
 * missing. `onEnd` is called when it ends by itself: at 60 seconds, or cut off by the phone.
 */
export async function record(onEnd: (r: Recorded) => void): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let recorder: MediaRecorder;
  try {
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, {
      ...(mimeType && { mimeType }),
      audioBitsPerSecond: 64_000,
    });
  } catch (err) {
    release();
    throw err;
  }
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);

  // The moving level. Without it the recording still works.
  let ctx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  try {
    ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    void ctx.resume().catch(() => {});
  } catch {
    analyser = null;
  }
  const wave = new Uint8Array(512);

  const started = performance.now();
  const seconds = () => (performance.now() - started) / 1000;
  let done: Promise<Recorded> | null = null;
  let dropped = false;
  const finish = (cut: boolean) =>
    (done ??= new Promise((resolve) => {
      const length = seconds();
      const end = () => {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', hidden);
        release();
        void ctx?.close().catch(() => {});
        const type = recorder.mimeType || parts[0]?.type || 'audio/mp4';
        resolve({ audio: new Blob(parts, { type }), seconds: length, cut });
      };
      if (recorder.state === 'inactive') return end();
      recorder.onstop = end;
      recorder.stop();
    }));
  const byItself = (cut: boolean) => {
    if (done || dropped) return;
    void finish(cut).then((r) => !dropped && onEnd(r));
  };
  const hidden = () => document.visibilityState === 'hidden' && byItself(true);
  const timer = setTimeout(() => byItself(false), MAX_SECONDS * 1000);
  document.addEventListener('visibilitychange', hidden);
  stream.getAudioTracks()[0]?.addEventListener('ended', () => byItself(true));
  recorder.onerror = () => byItself(true);
  recorder.start(1000);

  return {
    level() {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(sum / wave.length) * 6);
    },
    seconds,
    stop: () => finish(false),
    cancel() {
      dropped = true;
      void finish(false);
    },
  };
}

/** The recording as base64, which is how the models take it. */
export const toBase64 = (audio: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(audio);
  });
