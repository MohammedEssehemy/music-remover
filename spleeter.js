// Spleeter 2stems voice/music separation (onnxruntime-web), as a stream: audio goes in
// as it arrives, and each ~11.9 s is separated and sent on as soon as it is complete.
// Memory stays at about one split, whatever the length of the clip.
// No browser APIs: the caller passes in the ort module and the model bytes, so this
// also runs in Node for tests.
import { makeFFT, hannPeriodic } from './lib.js';

export const SPLEETER_RATE = 44100;
const N = 4096;        // FFT size
const H = 1024;        // hop
const BINS = N / 2 + 1;
const F = 1024;        // bins the model sees (up to ~11 kHz); higher bins are dropped
const T = 512;         // frames per model run (~11.9 s); the model accepts no other size

// Joins two Float32Arrays (a's tail is kept from `from`).
function joined(a, from, b) {
  const out = new Float32Array(a.length - from + b.length);
  out.set(a.subarray(from)); out.set(b, a.length - from);
  return out;
}

export async function createSpleeter(ort, vocalsModel, accompanimentModel) {
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const vocals = await ort.InferenceSession.create(vocalsModel, opts);
  const accomp = await ort.InferenceSession.create(accompanimentModel, opts);
  const fft = makeFFT(N);
  const win = hannPeriodic(N);

  // A separation of one clip. push() stereo audio at 44.1 kHz as it arrives, then end().
  // emit(Float32Array) gets the voice as mono, in order. Await each call before the next.
  function createStream({ bias = 6 } = {}, emit) {
    const b2 = bias * bias;
    // Coordinates: sample j of the clip sits at "padded" position j + N/2 (frames are
    // centred, so frame t covers padded [t*H, t*H + N)).
    let inL = new Float32Array(0), inR = new Float32Array(0), inBase = 0; // clip samples [inBase, inBase + length)
    let total = 0, ended = false;
    let next = 0;     // next frame to run
    let emitted = 0;  // clip samples already sent
    let out = new Float32Array(0), wsum = new Float32Array(0), outBase = 0; // padded [outBase, ...)

    const re = [new Float64Array(N), new Float64Array(N)];
    const im = [new Float64Array(N), new Float64Array(N)];
    const ore = new Float64Array(N), oim = new Float64Array(N);

    const sample = (buf, j) => { const k = j - inBase; return k >= 0 && k < buf.length ? buf[k] : 0; };

    async function runSplit(s0, count) {
      // Room in the overlap-add buffers for this split's frames.
      const need = (s0 + count - 1) * H + N - outBase;
      if (out.length < need) {
        const o = new Float32Array(need), w = new Float32Array(need);
        o.set(out); w.set(wsum); out = o; wsum = w;
      }
      const spec = [[], []];
      const mag = new Float32Array(2 * T * F); // [ch][frame][bin], zero-padded to T frames
      for (let t = 0; t < count; t++) {
        const start = (s0 + t) * H - N / 2; // clip sample at the frame's first point
        for (let c = 0; c < 2; c++) {
          const src = c === 0 ? inL : inR;
          for (let i = 0; i < N; i++) { re[c][i] = sample(src, start + i) * win[i]; im[c][i] = 0; }
          fft(re[c], im[c]);
          spec[c].push({ re: re[c].slice(0, BINS), im: im[c].slice(0, BINS) });
          const base = (c * T + t) * F;
          for (let k = 0; k < F; k++) mag[base + k] = Math.hypot(re[c][k], im[c][k]);
        }
      }

      const x = new ort.Tensor('float32', mag, [2, 1, T, F]);
      const v = (await vocals.run({ x })).y.data;
      const a = (await accomp.run({ x })).y.data;

      for (let t = 0; t < count; t++) {
        // Mask each channel, mix to mono in the spectrum (it is linear), then invert once.
        ore.fill(0); oim.fill(0);
        for (let c = 0; c < 2; c++) {
          const base = (c * T + t) * F;
          const { re: sr, im: si } = spec[c][t];
          for (let k = 0; k < F; k++) {
            const vv = v[base + k] * v[base + k], aa = b2 * a[base + k] * a[base + k];
            const m = (vv + 1e-10) / (vv + aa + 2e-10) / 2;
            ore[k] += sr[k] * m; oim[k] += si[k] * m;
          }
        }
        for (let k = 1; k < N / 2; k++) { ore[N - k] = ore[k]; oim[N - k] = -oim[k]; } // real signal
        fft(ore, oim, true);
        const o = (s0 + t) * H - outBase;
        for (let i = 0; i < N; i++) { out[o + i] += ore[i] * win[i]; wsum[o + i] += win[i] * win[i]; }
      }
    }

    // Runs every split whose input is complete, and sends what became final.
    async function pump() {
      for (;;) {
        const frames = ended ? Math.floor((total + H) / H) + 1 : Infinity;
        if (next >= frames) return;
        const count = Math.min(T, frames - next);
        if (!ended && total < (next + count - 1) * H + N / 2) return; // split not fully arrived
        await runSplit(next, count);
        next += count;

        // Everything before the next frame's start is final.
        const ready = next >= frames ? total : Math.min(total, next * H - N / 2);
        if (ready > emitted) {
          const piece = new Float32Array(ready - emitted);
          for (let i = 0; i < piece.length; i++) {
            const p = emitted + i + N / 2 - outBase;
            piece[i] = wsum[p] > 1e-8 ? out[p] / wsum[p] : 0;
          }
          emitted = ready;
          await emit(piece);
        }
        // Drop what no later frame needs.
        const keepOut = next * H - outBase;
        out = out.slice(keepOut); wsum = wsum.slice(keepOut); outBase = next * H;
        const keepIn = Math.max(0, next * H - N / 2 - inBase);
        inL = inL.slice(keepIn); inR = inR.slice(keepIn); inBase += keepIn;
      }
    }

    return {
      async push(left, right) {
        inL = joined(inL, 0, left); inR = joined(inR, 0, right ?? left);
        total += left.length;
        await pump();
      },
      async end() { ended = true; await pump(); },
    };
  }

  // Whole-clip helper (same result as one push and end).
  async function separate(left, right, options, emit) {
    const s = createStream(options, emit);
    await s.push(left, right);
    await s.end();
  }

  return { createStream, separate, sampleRate: SPLEETER_RATE };
}
