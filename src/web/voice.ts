// 019: the phone's side of a conversation: microphone up, voice down, over one socket.
import { DOWN_RATE, type EndReason, type FromPhone, type ToPhone } from '../shared/companion';

export interface Voice {
  /** True while its voice is coming out of this phone. */
  speaking(): boolean;
  /** Loudness of the microphone now, 0 to 1. */
  level(): number;
  tell(m: FromPhone): void;
  end(): void;
}

export const canTalk = () =>
  typeof AudioWorkletNode !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

/**
 * Starts a conversation. Call it from a tap: an iPhone plays sound only after one. Rejects with the
 * browser's own error when the microphone is refused. `onEnd` is called once, whatever ended it.
 */
export async function talk(
  first: boolean,
  on: (m: ToPhone) => void,
  onEnd: (why: EndReason) => void,
): Promise<Voice> {
  const ctx = new AudioContext();
  void ctx.resume().catch(() => {});
  let stream: MediaStream | null = null;
  let ws: WebSocket | null = null;
  let over = false;
  const finish = (why: EndReason) => {
    if (over) return;
    over = true;
    document.removeEventListener('visibilitychange', hidden);
    stream?.getTracks().forEach((t) => t.stop()); // FR-1912: the microphone is off after every ending
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close();
    // The goodbye may still be playing; anything else stops at once.
    const wait = why === 'silent' || why === 'limit' ? Math.max(0, playAt - ctx.currentTime) : 0;
    setTimeout(() => void ctx.close().catch(() => {}), Math.min(wait, 8) * 1000);
    onEnd(why);
  };
  const hidden = () => document.visibilityState === 'hidden' && finish('left');

  let playAt = 0;
  const playing = new Set<AudioBufferSourceNode>();
  const play = (bytes: ArrayBuffer) => {
    const pcm = new Int16Array(bytes);
    if (!pcm.length || over) return;
    const buffer = ctx.createBuffer(1, pcm.length, DOWN_RATE);
    const out = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i++) out[i] = pcm[i]! / 32768;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    playAt = Math.max(playAt, ctx.currentTime + 0.08);
    node.start(playAt);
    playAt += buffer.duration;
    playing.add(node);
    node.onended = () => playing.delete(node);
  };
  const hush = () => {
    playing.forEach((n) => n.stop());
    playing.clear();
    playAt = 0;
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true, // or it would hear itself
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    await ctx.audioWorklet.addModule('/companion-mic.js');
  } catch (err) {
    stream?.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
    throw err;
  }
  document.addEventListener('visibilitychange', hidden);
  stream.getAudioTracks()[0]?.addEventListener('ended', () => finish('left'));

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const socket = new WebSocket(
    `${proto}://${location.host}/api/companion/talk${first ? '?first=1' : ''}`,
  );
  ws = socket;
  socket.binaryType = 'arraybuffer';
  let ready = false;
  socket.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
    if (typeof e.data !== 'string') return play(e.data);
    const m = JSON.parse(e.data) as ToPhone;
    if (m.t === 'ready') ready = true;
    if (m.t === 'interrupted') hush();
    if (m.t === 'end') finish(m.why);
    else on(m);
  };
  socket.onclose = () => finish(ready ? 'dropped' : 'failed');

  const source = ctx.createMediaStreamSource(stream);
  const mic = new AudioWorkletNode(ctx, 'companion-mic', { numberOfOutputs: 0 });
  source.connect(mic);
  let loud = 0;
  mic.port.onmessage = (e: MessageEvent<ArrayBuffer>) => {
    let sum = 0;
    const piece = new Int16Array(e.data);
    for (const v of piece) sum += (v / 32768) ** 2;
    loud = Math.min(1, Math.sqrt(sum / piece.length) * 6);
    if (ready && socket.readyState === WebSocket.OPEN) socket.send(e.data);
  };

  return {
    speaking: () => playAt > ctx.currentTime,
    level: () => loud,
    tell: (m) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(m)),
    end() {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'end' }));
      finish('tapped');
    },
  };
}
