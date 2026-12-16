// Live DeepFilterNet3 on a video's sound, inside the page's audio thread.
// The context runs at 48 kHz (the model's rate); each 480-sample frame is cleaned as
// soon as it is complete, so the sound is ~40 ms late (one frame + the model's delay).
import './worklet-env.js';
import { initSync, df_create, df_get_frame_length, df_process_frame, df_set_atten_lim } from '../df/df.js';

class VoiceOnly extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const { wasm, model, atten } = options.processorOptions;
    initSync(new Uint8Array(wasm)); // once per page: later calls return at once
    this.st = df_create(new Uint8Array(model), atten);
    const hop = this.hop = df_get_frame_length(this.st);
    this.frame = new Float32Array(hop); this.fill = 0;
    // Output queue, primed with one frame of silence so it never runs dry.
    this.queue = new Float32Array(hop * 8); this.head = 0; this.size = hop;
    this.bypass = false;
    this.port.onmessage = ({ data }) => {
      if ('atten' in data) df_set_atten_lim(this.st, data.atten);
      if ('bypass' in data) this.bypass = data.bypass;
    };
    this.port.postMessage({ ready: true, hop });
  }

  process(inputs, outputs) {
    const input = inputs[0], output = outputs[0], n = output[0].length;
    if (!input.length) { // nothing playing: no work
      for (const ch of output) ch.fill(0);
      return true;
    }
    if (this.bypass) {
      output.forEach((ch, c) => ch.set(input[Math.min(c, input.length - 1)]));
      return true;
    }
    const q = this.queue, cap = q.length, hop = this.hop;
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let c = 0; c < input.length; c++) m += input[c][i];
      this.frame[this.fill++] = m / input.length;
      if (this.fill === hop) {
        const y = df_process_frame(this.st, this.frame);
        let w = (this.head + this.size) % cap;
        for (let k = 0; k < hop; k++) { q[w] = y[k]; w = w + 1 === cap ? 0 : w + 1; }
        this.size += hop;
        this.fill = 0;
      }
    }
    const out = output[0];
    for (let i = 0; i < n; i++) {
      if (this.size) { out[i] = q[this.head]; this.head = (this.head + 1) % cap; this.size--; } else out[i] = 0;
    }
    for (let c = 1; c < output.length; c++) output[c].set(out);
    return true;
  }
}

registerProcessor('voice-only', VoiceOnly);
