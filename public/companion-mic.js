// 019: turns the microphone's sound into 16 kHz, 16-bit pieces of a tenth of a second.
// A file of its own because the browser runs it apart from the page.
const OUT = 16000;
class Mic extends AudioWorkletProcessor {
  constructor() {
    super();
    this.piece = new Int16Array(OUT / 10);
    this.n = 0;
    this.sum = 0;
    this.count = 0;
    this.phase = 0;
  }
  process(inputs) {
    const sound = inputs[0] && inputs[0][0];
    if (!sound) return true;
    // Each output sample is the average of the input samples it covers.
    for (let i = 0; i < sound.length; i++) {
      this.sum += sound[i];
      this.count++;
      this.phase += OUT;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      const v = Math.max(-1, Math.min(1, this.sum / this.count));
      this.sum = this.count = 0;
      this.piece[this.n++] = v * 32767;
      if (this.n === this.piece.length) {
        this.port.postMessage(this.piece.buffer, [this.piece.buffer]);
        this.piece = new Int16Array(OUT / 10);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('companion-mic', Mic);
