// Pure helpers: no browser APIs, so they can be tested in Node.

export const SAMPLE_RATE = 48000;

export const DEFAULT_SETTINGS = {
  defaultOn: false,   // run on sites with no rule of their own
  enabledSites: [],   // sites switched on (wins over defaultOn)
  disabledSites: [],  // sites switched off (wins over defaultOn)
  include: ['*'], exclude: [],
  engine: 'spleeter', // 'spleeter' (voice/music separation) or 'deepfilternet' (noise removal)
  spleeterBias: 6,    // how hard Spleeter leans towards calling a sound music (1 = model default)
  dfnAtten: 30,       // DeepFilterNet attenuation limit in dB (100 = full)
  siteHosts: {},      // site -> other hosts its audio comes from, allowed with it
  video: true,        // also clean videos' sound, live, with DeepFilterNet
  videoAtten: 30,     // its attenuation limit in dB
};

// The site a page belongs to, as shown and stored by the popup: host without "www.".
export function siteOf(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : '';
  } catch { return ''; }
}

export const coversSite = (site, d) => site === d || site.endsWith('.' + d);

// The site's own on/off rule: the most specific entry covering it (a subdomain beats
// its parent domain), or null if it has none.
export function siteRule(site, { enabledSites, disabledSites }) {
  let best = null;
  for (const [list, on] of [[enabledSites, true], [disabledSites, false]]) {
    for (const d of list) {
      if (coversSite(site, d) && (!best || d.length > best.domain.length)) best = { domain: d, on };
    }
  }
  return best;
}

// ---- access to websites ------------------------------------------------------
// The add-on asks for no site at install. Switching a site on asks Firefox for that
// site (with its subdomains) and for the other hosts its audio comes from (a CDN, a
// book player in a frame), each by exact host. "On for all sites" asks for all sites.
// settings.siteHosts remembers which extra hosts belong to which site, so switching
// the site off gives their access back too.
const exactOnly = (h) => /^[\d.]+$|[:\[]/.test(h) || !h.includes('.'); // IPs, localhost
export const ALL_SITES = '*://*/*';
export const sitePattern = (site) => (exactOnly(site) ? `*://${site}/*` : `*://*.${site}/*`);
export const hostPattern = (host) => `*://${host}/*`;

// The origins the current settings need, as Firefox match patterns.
export function neededOrigins({ defaultOn, enabledSites, siteHosts = {} }) {
  if (defaultOn) return [ALL_SITES];
  return [...new Set(enabledSites.flatMap((s) => [sitePattern(s), ...(siteHosts[s] || []).map(hostPattern)]))];
}

export function isSiteOn(site, settings) {
  const rule = site ? siteRule(site, settings) : null;
  return rule ? rule.on : settings.defaultOn;
}

// The site lists after switching `site` to `on`: the site's own entry is dropped, and
// added back only if a parent domain's rule or the default would say otherwise.
export function setSite(site, on, settings) {
  const enabledSites = settings.enabledSites.filter((d) => d !== site);
  const disabledSites = settings.disabledSites.filter((d) => d !== site);
  const inherited = isSiteOn(site, { ...settings, enabledSites, disabledSites });
  if (on !== inherited) (on ? enabledSites : disabledSites).push(site);
  return { enabledSites, disabledSites };
}

// A pattern matches if it appears anywhere in the URL; * stands for any text.
// "*" matches everything, "fliphtml5.com" matches any URL containing it,
// "*.example.com/*.mp3" matches mp3 files under example.com subdomains.
export function patternToRegExp(pattern) {
  const body = pattern.trim().split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(body, 'i');
}

// One pattern per line; blank lines and lines starting with # are ignored.
export function parsePatterns(text) {
  return text.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
}

// Compiles settings into a test over one or more URLs (the audio file and the page
// playing it): some URL is included by a pattern, and none is excluded.
export function makeUrlMatcher({ include, exclude }) {
  const inc = include.map(patternToRegExp);
  const exc = exclude.map(patternToRegExp);
  return (...urls) => {
    const u = urls.filter(Boolean);
    return u.some((x) => inc.some((r) => r.test(x))) && !u.some((x) => exc.some((r) => r.test(x)));
  };
}

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;

// Guess from the URL path alone (used before the reply arrives).
export function hasAudioExtension(url) {
  try { return AUDIO_EXT.test(new URL(url).pathname); } catch { return false; }
}

// Decide from the reply: audio Content-Type, or a generic type on an audio-looking URL.
export function isAudioResponse(url, contentType = '') {
  const ct = contentType.toLowerCase();
  if (ct.startsWith('audio/')) return true;
  const generic = !ct || ct.startsWith('application/octet-stream') || ct.startsWith('binary/');
  return generic && hasAudioExtension(url);
}

// Mix an AudioBuffer-like object ({numberOfChannels, length, getChannelData}) to mono.
export function toMono(buf) {
  const n = buf.numberOfChannels;
  if (n === 1) return buf.getChannelData(0).slice();
  const out = new Float32Array(buf.length);
  for (let c = 0; c < n; c++) {
    const ch = buf.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i] / n;
  }
  return out;
}

// Run a frame-based enhancer over a whole clip.
// processFrame(Float32Array(hop)) -> Float32Array(hop). The model output lags the
// input by `delay` samples (STFT delay + lookahead), so we pad and shift it back.
export async function enhance(x, hop, delay, processFrame, yieldEvery = 200) {
  const total = x.length + delay;
  const frames = Math.ceil(total / hop);
  const out = new Float32Array(frames * hop);
  const frame = new Float32Array(hop);
  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    frame.fill(0);
    if (start < x.length) frame.set(x.subarray(start, Math.min(start + hop, x.length)));
    out.set(processFrame(frame), start);
    if (yieldEvery && f % yieldEvery === yieldEvery - 1) await new Promise((r) => setTimeout(r, 0));
  }
  return out.subarray(delay, delay + x.length);
}

// 16-bit PCM mono WAV, written as a header plus sample chunks so it can be streamed.
export function wavHeader(numSamples, sampleRate = SAMPLE_RATE) {
  const dataLen = numSamples * 2;
  const v = new DataView(new ArrayBuffer(44));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, dataLen, true);
  return new Uint8Array(v.buffer);
}

export function pcm16(samples) {
  const v = new DataView(new ArrayBuffer(samples.length * 2));
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Uint8Array(v.buffer);
}

export function encodeWav(samples, sampleRate = SAMPLE_RATE) {
  return concat([wavHeader(samples.length, sampleRate), pcm16(samples)]);
}

// ---- mp3 ---------------------------------------------------------------------
// Firefox keeps the server's Content-Type and Content-Length even when an add-on
// changes them, so the cleaned audio goes back as an mp3 of the original's exact
// length, reusing the original's ID3 tag and Xing frame (which carry the duration).
const MPEG1_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MPEG1_RATES = [44100, 48000, 32000];

function frameAt(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xfe) !== 0xfa) return null; // MPEG-1 Layer III
  const kbps = MPEG1_KBPS[b[i + 2] >> 4], sampleRate = MPEG1_RATES[(b[i + 2] >> 2) & 3];
  if (!kbps || !sampleRate) return null;
  const length = Math.floor((144000 * kbps) / sampleRate) + ((b[i + 2] >> 1) & 1);
  return { kbps, sampleRate, channels: (b[i + 3] >> 6) === 3 ? 1 : 2, length };
}

// Where the audio frames start and how they are encoded, or null if this is not an
// MPEG-1 Layer III file (or not enough of it has arrived yet to tell). `head` is the
// ID3 tag plus the Xing/Info frame, if any. `total` is the file's full byte length.
export function mp3Layout(b, total = b.length) {
  let i = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) { // "ID3"
    i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f)) + (b[5] & 0x10 ? 10 : 0);
  }
  const limit = Math.min(b.length - 4, i + 65536);
  while (i < limit && !(frameAt(b, i) && frameAt(b, i + frameAt(b, i).length))) i++; // two frames in a row
  const first = frameAt(b, i);
  if (!first || !frameAt(b, i + first.length)) return null;
  const frame = b.subarray(i, i + first.length);
  const tag = String.fromCharCode(...frame.subarray(0, Math.min(frame.length, 200)));
  const at = tag.search(/Xing|Info/);
  const headLength = at >= 0 ? i + first.length : i;
  // Duration: the Xing frame count if there is one, else the file is taken as CBR.
  let seconds = ((total - headLength) * 8) / (first.kbps * 1000);
  if (at >= 0 && frame[at + 7] & 1) {
    const frames = ((frame[at + 8] << 24) | (frame[at + 9] << 16) | (frame[at + 10] << 8) | frame[at + 11]) >>> 0;
    if (frames) seconds = (frames * 1152) / first.sampleRate;
  }
  return { headLength, sampleRate: first.sampleRate, channels: first.channels, totalLength: total, seconds };
}

// The highest standard bitrate whose frames fit in the original's audio bytes.
export function fittingKbps(layout, seconds = layout.seconds) {
  const avg = ((layout.totalLength - layout.headLength) * 8) / seconds / 1000;
  const fits = MPEG1_KBPS.filter((k) => k >= 32 && k <= avg * 0.98);
  return fits.length ? fits[fits.length - 1] : 32;
}

// Turns float pieces into mp3 bytes laid out like the original: its head, then frames
// from `Encoder` (lamejs Mp3Encoder), never longer than the original, padded at the end.
export function createMp3Writer(Encoder, original, layout, seconds = layout.seconds) {
  const enc = new Encoder(layout.channels, layout.sampleRate, fittingKbps(layout, seconds));
  let written = 0;
  const cap = (bytes) => {
    const room = layout.totalLength - written;
    const out = bytes.length > room ? bytes.subarray(0, room) : bytes;
    written += out.length;
    return out;
  };
  const toInt16 = (x) => {
    const y = new Int16Array(x.length);
    for (let i = 0; i < x.length; i++) { const s = Math.max(-1, Math.min(1, x[i])); y[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
    return y;
  };
  const bytes = (i8) => new Uint8Array(i8.buffer, i8.byteOffset, i8.length);
  return {
    start: () => cap(original.slice(0, layout.headLength)),
    write(samples) {
      if (!samples.length) return new Uint8Array(0);
      const pcm = toInt16(samples);
      const out = layout.channels === 2 ? enc.encodeBuffer(pcm, pcm) : enc.encodeBuffer(pcm);
      return cap(bytes(out));
    },
    end() {
      const tail = cap(bytes(enc.flush()));
      const pad = new Uint8Array(layout.totalLength - written); // zero padding: decoders skip it
      written += pad.length;
      return concat([tail, pad]);
    },
  };
}

// Linear resampling, for the rare clip whose rate differs from the engine's.
export function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.round((x.length * to) / from), y = new Float32Array(n), r = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * r, j = Math.floor(p), f = p - j;
    y[i] = (x[j] ?? 0) * (1 - f) + (x[j + 1] ?? x[j] ?? 0) * f;
  }
  return y;
}

// Streaming windowed-sinc resampler: push() pieces in, get the matching pieces out;
// end() returns the rest, so the whole output has round(input * to / from) samples.
export function createResampler(from, to, taps = 16, phases = 256) {
  if (from === to) return { push: (x) => x, end: () => new Float32Array(0) };
  const step = from / to, cutoff = Math.min(1, to / from), width = 2 * taps;
  const table = new Float32Array(phases * width); // [phase][k], k-th input around the point
  for (let p = 0; p < phases; p++) {
    for (let k = 0; k < width; k++) {
      const d = p / phases + taps - 1 - k;
      const w = Math.abs(d) >= taps ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / taps);
      const t = Math.PI * d * cutoff;
      table[p * width + k] = cutoff * (t === 0 ? 1 : Math.sin(t) / t) * w;
    }
  }
  let buf = new Float32Array(taps - 1), base = -(taps - 1); // zeros before the start
  let n = 0, total = 0;
  function produce(maxOut) {
    const avail = base + buf.length;
    const room = Math.max(0, Math.min(maxOut - n, Math.ceil((avail - taps) / step) - n + 1));
    const out = new Float32Array(room);
    let o = 0;
    for (; o < room; o++, n++) {
      const pos = n * step, i = Math.floor(pos);
      if (i + taps >= avail) break;
      const row = Math.floor((pos - i) * phases) * width, j0 = i - taps + 1 - base;
      let acc = 0;
      for (let k = 0; k < width; k++) acc += buf[j0 + k] * table[row + k];
      out[o] = acc;
    }
    const keep = Math.floor(n * step) - taps + 1 - base;
    if (keep > 0) { buf = buf.slice(keep); base += keep; }
    return out.subarray(0, o);
  }
  const add = (x) => { const b = new Float32Array(buf.length + x.length); b.set(buf); b.set(x, buf.length); buf = b; };
  return {
    push(x) { add(x); total += x.length; return produce(Infinity); },
    end() { add(new Float32Array(taps + 1)); return produce(Math.round((total * to) / from)); },
  };
}

// Streaming version of enhance(): push() pieces of any size, end() returns the rest.
// The output is aligned (the model's delay removed) and as long as the input.
export function createEnhancer(hop, delay, processFrame, yieldEvery = 200) {
  let pending = new Float32Array(0), received = 0, sent = 0, skip = delay, frames = 0;
  async function run(x) {
    const all = new Float32Array(pending.length + x.length); all.set(pending); all.set(x, pending.length);
    const count = Math.floor(all.length / hop), out = new Float32Array(count * hop);
    for (let f = 0; f < count; f++) {
      out.set(processFrame(all.subarray(f * hop, (f + 1) * hop)), f * hop);
      if (yieldEvery && ++frames % yieldEvery === 0) await new Promise((r) => setTimeout(r, 0));
    }
    pending = all.slice(count * hop);
    const cut = Math.min(skip, out.length); skip -= cut;
    return out.subarray(cut);
  }
  return {
    async push(x) { received += x.length; const y = await run(x); sent += y.length; return y; },
    async end() {
      const need = received - sent; // samples still owed
      const y = await run(new Float32Array(Math.ceil((pending.length + skip + need) / hop) * hop - pending.length));
      return y.subarray(0, need);
    },
  };
}

// In-place radix-2 complex FFT of size n (a power of two). inverse=true also divides by n.
export function makeFFT(n) {
  const bits = Math.log2(n);
  if (!Number.isInteger(bits)) throw new Error('FFT size must be a power of two');
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
  return function fft(re, im, inverse = false) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const sign = inverse ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * step], wi = sign * sin[k * step];
          const a = start + k, b = a + half;
          const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
    if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };
}

export function hannPeriodic(n) {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

export function concat(chunks) {
  const len = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
