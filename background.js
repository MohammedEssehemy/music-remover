// مزيل الموسيقى - Music Remover: swaps mp3 files on the sites you choose for a cleaned mp3 with the
// background music removed: by Spleeter (voice/music separation, the default) or
// DeepFilterNet3 (noise removal). The file is cleaned while it downloads, and the
// result is streamed to the page as it is made.
// The reply stays an mp3 of the original's exact byte length, because Firefox keeps
// the server's Content-Type and Content-Length whatever an add-on sets.
import initDf, { df_create, df_get_frame_length, df_process_frame, df_set_atten_lim } from './df/df.js';
import * as ort from './ort/ort.wasm.mjs';
import { createSpleeter } from './spleeter.js';
import { Mp3Encoder } from './lame/lamejs.js';
import {
  SAMPLE_RATE, DEFAULT_SETTINGS, makeUrlMatcher, hasAudioExtension, isAudioResponse,
  siteOf, isSiteOn, setSite, coversSite, hostPattern, neededOrigins, concat, mp3Layout, createMp3Writer, createResampler, createEnhancer,
} from './lib.js';

ort.env.wasm.wasmPaths = browser.runtime.getURL('ort/');
ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which the add-on page lacks
ort.env.wasm.proxy = false;

const ALL = { urls: ['http://*/*', 'https://*/*'] };

// ---- settings ---------------------------------------------------------------
let settings = { ...DEFAULT_SETTINGS };
let urlMatches = makeUrlMatcher(settings);

function applySettings(s) {
  settings = { ...DEFAULT_SETTINGS, ...s };
  urlMatches = makeUrlMatcher(settings);
  browser.tabs.query({}).then((tabs) => tabs.forEach(showTabState)).catch(() => {});
  registerScripts();
  pruneAccess();
}

// ---- access to websites ------------------------------------------------------
// See neededOrigins in lib.js. The popup asks Firefox for access and tells us what it
// asked for and why (an "intent"); the settings change is saved here once Firefox has
// granted it, so it holds even if the popup closed while Firefox was asking.
let intent = null; // { origins, site, hosts, enable, defaultOn, at }

async function commitIntent() {
  if (!intent || Date.now() - intent.at > 10 * 60e3) { intent = null; return false; }
  if (!(await browser.permissions.contains({ origins: intent.origins }))) return false;
  const { site, hosts = [], enable, defaultOn } = intent;
  intent = null;
  const s = { ...DEFAULT_SETTINGS, ...(await browser.storage.local.get(DEFAULT_SETTINGS)) };
  const change = {};
  if (enable) Object.assign(change, setSite(site, true, s));
  if (defaultOn) change.defaultOn = true;
  if (site && hosts.length) {
    change.siteHosts = { ...s.siteHosts, [site]: [...new Set([...(s.siteHosts[site] || []), ...hosts])] };
  }
  await browser.storage.local.set(change);
  return true;
}
browser.permissions.onAdded.addListener(() => { commitIntent(); forgetCoveredHosts(); });

// Gives back access the settings no longer need: a site switched off takes the hosts
// its audio came from with it (unless another site that is on uses them too).
async function pruneAccess() {
  const keep = new Set([...neededOrigins(settings), ...(intent?.origins || [])]);
  const { origins = [] } = await browser.permissions.getAll();
  const drop = origins.filter((o) => !keep.has(o));
  if (drop.length) await browser.permissions.remove({ origins: drop }).catch(() => {});
}

// discover.js runs on the sites switched on and on their audio hosts; video/content.js
// too when video cleaning is on. Registered again whenever the settings change.
// Changes are chained so a quick on/off/on never leaves two registrations.
let registered = Promise.resolve([]);
function registerScripts() {
  const matches = neededOrigins(settings);
  const files = ['discover.js', ...(settings.video ? ['video/content.js'] : [])];
  registered = registered.then(async (old) => {
    await Promise.all(old.map((r) => r.unregister().catch(() => {})));
    if (!matches.length) return [];
    return Promise.all(files.map((file) => browser.contentScripts.register({
      matches, js: [{ file }], allFrames: true, runAt: 'document_start',
    }))).catch((err) => { console.warn('[voice-only] scripts not registered:', err.message); return []; });
  });
}

// Hosts a page on a switched-on site gets audio from, without access yet: shown in the
// popup to allow, with a "+" on the toolbar button.
const pendingHosts = new Map(); // tabId -> Map(host -> 'audio' | 'player')

async function noteHost(tab, host, kind) {
  const site = siteOf(tab?.url || '');
  if (!site || !isSiteOn(site, settings) || coversSite(host, site)) return;
  if (await browser.permissions.contains({ origins: [hostPattern(host)] })) return;
  const hosts = pendingHosts.get(tab.id) || new Map();
  if (hosts.get(host) === 'audio') return;
  hosts.set(host, kind);
  pendingHosts.set(tab.id, hosts);
  showCount(tab.id);
}

async function forgetCoveredHosts() {
  for (const [tabId, hosts] of pendingHosts) {
    for (const host of hosts.keys()) {
      if (await browser.permissions.contains({ origins: [hostPattern(host)] })) hosts.delete(host);
    }
    if (!hosts.size) pendingHosts.delete(tabId);
    showCount(tabId);
  }
}

browser.storage.local.get(DEFAULT_SETTINGS).then(applySettings);
browser.storage.onChanged.addListener(() => browser.storage.local.get(DEFAULT_SETTINGS).then(applySettings));

// ---- per-tab count (badge + popup) ---------------------------------------------
const cleanedCount = new Map(); // tabId -> files cleaned since the page loaded

function showCount(tabId) {
  const n = cleanedCount.get(tabId) || 0;
  const more = pendingHosts.get(tabId)?.size > 0; // audio from a host not allowed yet
  browser.browserAction.setBadgeText({ tabId, text: more ? '+' : n ? String(n) : null }).catch(() => {});
}

// Toolbar icon and tooltip follow the on/off state of the tab's site.
function showTabState(tab) {
  if (!tab?.url) return;
  const site = siteOf(tab.url);
  const on = !!site && isSiteOn(site, settings);
  browser.browserAction.setIcon({ tabId: tab.id, path: on ? 'icons/on.svg' : 'icons/off.svg' }).catch(() => {});
  browser.browserAction.setTitle({ tabId: tab.id, title: `مزيل الموسيقى: ${on ? 'on' : 'off'}${site ? ` for ${site}` : ''}` }).catch(() => {});
}
browser.tabs.onUpdated.addListener((tabId, change, tab) => { if (change.url || change.status === 'loading') showTabState(tab); });
browser.tabs.onActivated.addListener(({ tabId }) => browser.tabs.get(tabId).then(showTabState).catch(() => {}));
function countCleaned(tabId) {
  if (tabId < 0) return;
  cleanedCount.set(tabId, (cleanedCount.get(tabId) || 0) + 1);
  showCount(tabId);
}
browser.tabs.onRemoved.addListener((tabId) => { cleanedCount.delete(tabId); pendingHosts.delete(tabId); });

browser.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'tabInfo') {
    const hosts = [...(pendingHosts.get(msg.tabId) || [])].map(([host, kind]) => ({ host, kind }));
    return Promise.resolve({ cleaned: cleanedCount.get(msg.tabId) || 0, hosts });
  }
  if (msg?.type === 'sourceHost' && sender.tab) { noteHost(sender.tab, msg.host, msg.kind); return undefined; }
  if (msg?.type === 'intent') { intent = { ...msg.intent, at: Date.now() }; return commitIntent(); }
  if (msg?.type === 'videoConfig') { // from video/content.js, in any frame of a tab
    const page = sender.tab?.url || sender.url || '';
    const on = settings.video && isSiteOn(siteOf(page), settings) && urlMatches(sender.url || page, page);
    return Promise.resolve({ on, atten: settings.videoAtten });
  }
  return undefined;
});

// ---- engines ----------------------------------------------------------------
const engines = {};
function loadOnce(name, load) {
  if (!engines[name]) {
    engines[name] = load();
    engines[name].catch(() => { delete engines[name]; });
  }
  return engines[name];
}
const bytes = async (path) => new Uint8Array(await (await fetch(browser.runtime.getURL(path))).arrayBuffer());

const getSpleeter = () => loadOnce('spleeter', async () =>
  createSpleeter(ort, await bytes('model/spleeter/vocals.fp16.onnx'), await bytes('model/spleeter/accompaniment.fp16.onnx')));

const getDeepFilter = () => loadOnce('deepfilternet', async () => {
  await initDf(browser.runtime.getURL('df/df_bg.wasm'));
  const st = df_create(await bytes('model/DeepFilterNet3_onnx.tar.gz'), 100);
  const hop = df_get_frame_length(st);
  // DFN3: fft = 2*hop, lookahead = 2 frames -> delay = (fft - hop) + 2*hop = 3*hop
  return { st, hop, delay: 3 * hop };
});

const { MPEGDecoder } = globalThis['mpg123-decoder']; // loaded by background.html
const MAX_HEAD = 4 << 20; // bytes to look through for the first mp3 frames (big ID3 covers)

// Runs one clip through the chosen engine while it downloads: job.next() gives the
// file's bytes as they arrive, job.push() takes the mp3 bytes in order. Memory stays
// at about one 12 s piece, so a long file works like a short one.
async function process(job, s) {
  // 1. The file's head: what kind of mp3 it is and how long.
  let head = new Uint8Array(0), layout = null;
  if (!job.total) { // length unknown: read it all first, so the reply can match it
    for (let c; (c = await job.next());) head = concat([head, c]);
    job.total = head.length;
  }
  while (!(layout = mp3Layout(head, job.total))) {
    const c = await job.next();
    if (!c || head.length > MAX_HEAD) throw new Error('not an MPEG-1 Layer III file; left as it is');
    head = concat([head, c]);
  }

  // 2. The engine, then the original's head: the player learns the duration now.
  const dfn = s.engine === 'deepfilternet';
  const engine = await (dfn ? getDeepFilter() : getSpleeter());
  const rate = layout.sampleRate;
  const mp3 = createMp3Writer(Mp3Encoder, head, layout);
  job.headLength = layout.headLength;
  job.push(mp3.start());

  // 3. Decode as it arrives, clean, encode, send.
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const back = createResampler(dfn ? SAMPLE_RATE : engine.sampleRate, rate);
    let samples = 0;
    const send = (y) => {
      samples += y.length;
      const part = mp3.write(y);
      if (part.length) { job.push(part); job.audioStarted = true; }
    };
    const emit = (y) => send(back.push(y));

    let feed, end;
    if (dfn) {
      const { st, hop, delay } = engine;
      df_set_atten_lim(st, s.dfnAtten);
      const toDf = createResampler(rate, SAMPLE_RATE);
      const enh = createEnhancer(hop, delay, (f) => df_process_frame(st, f));
      feed = async (l, r) => emit(await enh.push(toDf.push(mix(l, r))));
      end = async () => { emit(await enh.push(toDf.end())); emit(await enh.end()); };
    } else {
      const toL = createResampler(rate, engine.sampleRate), toR = createResampler(rate, engine.sampleRate);
      const sep = engine.createStream({ bias: s.spleeterBias }, emit);
      feed = (l, r) => sep.push(toL.push(l), toR.push(r));
      end = async () => { await sep.push(toL.end(), toR.end()); await sep.end(); };
    }

    for (let c = head; c; c = await job.next()) {
      const { channelData: ch, samplesDecoded } = decoder.decode(c);
      if (samplesDecoded) await feed(ch[0], ch[1] ?? ch[0]);
    }
    await end();
    send(back.end());
    job.push(mp3.end());
    return samples / rate;
  } finally {
    decoder.free();
  }
}

const mix = (l, r) => {
  if (l === r) return l;
  const m = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) m[i] = (l[i] + r[i]) / 2;
  return m;
};

// One clip: fed with the file's bytes by the requests that fetch it (any of them, in
// order of byte offset), it keeps the cleaned bytes and passes them to every reader,
// so a file the player asks for twice (preload + play) is cleaned once.
class Job {
  constructor(total) {
    this.total = total;                 // the reply's byte length, or 0 if not known yet
    this.parts = []; this.size = 0;     // cleaned bytes so far
    this.readers = new Set(); this.done = false; this.error = null;
    this.inbox = []; this.received = 0; this.inputDone = false; this.wake = null;
    this.headLength = 0; this.audioStarted = false; this.aborted = false;
    this.users = 0;                     // requests that want this clip
  }
  // A request joins; the returned function is called when it leaves. The last one
  // to leave stops the work.
  hold() {
    this.users++;
    let left = false;
    return () => {
      if (left) return;
      left = true;
      if (--this.users === 0 && !this.done && !this.error) this.abort();
    };
  }
  // Input side.
  feed(offset, bytes) {
    const end = offset + bytes.length;
    if (this.inputDone || end <= this.received || offset > this.received) return;
    this.inbox.push(bytes.subarray(this.received - offset));
    this.received = end;
    this.poke();
  }
  endInput() { this.inputDone = true; this.poke(); }
  abort() { this.aborted = true; this.poke(); }
  poke() { const w = this.wake; this.wake = null; w?.(); }
  async next() { // the next input bytes, or null at the end of the file
    for (;;) {
      if (this.aborted) throw new Error('nobody is listening any more');
      if (this.inbox.length) return this.inbox.shift();
      if (this.inputDone) return null;
      await new Promise((r) => { this.wake = r; });
    }
  }
  // Output side.
  push(part) {
    if (!part.length) return;
    this.parts.push(part); this.size += part.length;
    for (const r of this.readers) r.data(part);
  }
  finish() { this.done = true; for (const r of this.readers) r.end(); this.readers.clear(); }
  fail(err) { this.error = err; for (const r of this.readers) r.fail(err); this.readers.clear(); }
  read(r) {
    for (const p of this.parts) r.data(p);
    if (this.done) r.end(); else if (this.error) r.fail(this.error); else this.readers.add(r);
    return () => this.readers.delete(r);
  }
}

// Clips run one after another: one model state, and the phone's CPU is not shared.
let queue = Promise.resolve();
const cache = new Map();
const CACHE_MAX = 40;
const CACHE_BYTES = 64 << 20; // cleaned bytes kept for replays

function trimCache() {
  let bytes = 0;
  for (const j of cache.values()) bytes += j.size;
  for (const [k, j] of cache) {
    if (cache.size <= CACHE_MAX && bytes <= CACHE_BYTES) break;
    if (!j.done) continue; // still in use
    cache.delete(k); bytes -= j.size;
  }
}

function clean(url, total) {
  const s = settings;
  const engineKey = s.engine === 'deepfilternet' ? `dfn${s.dfnAtten}` : `spl${s.spleeterBias}`;
  const key = `${engineKey} ${url.split(/[?#]/)[0]}`;
  const old = cache.get(key);
  if (old && !old.aborted && !old.error) return old;
  const job = new Job(total);
  cache.set(key, job);
  trimCache();
  queue = queue.then(async () => {
    const t0 = performance.now();
    try {
      if (job.aborted) throw new Error('nobody is listening any more');
      const secs = await process(job, s);
      console.log(`[voice-only] ${engineKey} ${url}: ${secs.toFixed(1)}s audio in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
      job.finish();
      trimCache();
    } catch (err) {
      if (cache.get(key) === job) cache.delete(key);
      job.inbox = [];
      job.fail(err);
    }
  });
  return job;
}

// ---- network hooks ----------------------------------------------------------
// The top-level page a request belongs to (an iframe's audio counts for the page around it).
function pageUrlOf(d) {
  if (d.type === 'main_frame') return d.url;
  if (d.frameAncestors?.length) return d.frameAncestors[d.frameAncestors.length - 1].url;
  return d.documentUrl || d.originUrl || '';
}

function wanted(d) {
  const page = pageUrlOf(d) || d.url;
  return isSiteOn(siteOf(page), settings) && urlMatches(d.url, page);
}

// A new page in a tab starts its count again.
browser.webRequest.onBeforeRequest.addListener((d) => {
  const had = cleanedCount.delete(d.tabId) | pendingHosts.delete(d.tabId);
  if (had) showCount(d.tabId);
}, { ...ALL, types: ['main_frame'] });

// For URLs that look like audio files, ask for the whole file, so the player never
// mixes original byte ranges with ours. Other media keeps its Range header; if the
// server then answers 206 (partial), that reply is left alone.
browser.webRequest.onBeforeSendHeaders.addListener((d) => {
  if (!hasAudioExtension(d.url) || !wanted(d)) return {};
  return { requestHeaders: d.requestHeaders.filter((h) => h.name.toLowerCase() !== 'range') };
}, ALL, ['blocking', 'requestHeaders']);

// A filter must exist before the body arrives. It is opened in onBeforeRequest for
// requests that may be audio and holds the body until the reply headers say what it
// is. Then it either passes the file through untouched, or feeds it to a Job as it
// arrives and writes the Job's cleaned bytes instead.
const filters = new Map(); // requestId -> request state

function openFilter(d) {
  const filter = browser.webRequest.filterResponseData(d.requestId);
  const f = {
    filter, mode: 'wait',     // 'wait' | 'swap' | 'pass'
    chunks: [],               // original bytes kept for a fallback (until audio flows)
    received: 0, wrote: 0, started: false, stopped: false, closed: false,
    job: null, leave: () => {}, onStart: null,
  };
  filters.set(d.requestId, f);
  // Nothing can be written before the reply starts.
  filter.onstart = () => { f.started = true; f.onStart?.(); };
  filter.ondata = (e) => {
    const bytes = new Uint8Array(e.data);
    if (f.mode === 'pass') { write(f, bytes); return; }
    if (f.chunks) f.chunks.push(bytes);
    if (f.mode === 'swap') {
      f.job.feed(f.received, bytes);
      if (f.job.audioStarted) f.chunks = null; // past the point of falling back
    }
    f.received += bytes.length;
  };
  filter.onstop = () => {
    filters.delete(d.requestId);
    f.stopped = true;
    if (f.mode === 'swap') f.job.endInput();
    else close(f);
  };
  filter.onerror = () => {
    filters.delete(d.requestId);
    console.warn('[voice-only] filter error:', filter.error);
    f.closed = true;
    f.leave();
  };
  return f;
}

function write(f, bytes) {
  if (f.closed || !bytes.length) return;
  try { f.filter.write(bytes); f.wrote += bytes.length; } catch (err) {
    // The page dropped the request (e.g. page turned): stop working for it.
    console.warn('[voice-only] request gone:', err.message);
    f.closed = true;
    f.leave();
  }
}

function close(f) {
  if (f.closed) return;
  f.closed = true;
  try { f.filter.close(); } catch { /* request already gone */ }
}

// Gives the page the original file, from where our bytes stop. The original's head
// is the same as ours, so this works as long as no cleaned audio was written.
function fallBack(f) {
  f.mode = 'pass';
  if (f.chunks) write(f, concat(f.chunks).subarray(f.wrote));
  f.chunks = null;
  if (f.stopped) close(f);
}

function letThrough(f) {
  f.mode = 'pass';
  for (const c of f.chunks) write(f, c);
  f.chunks = null;
}

function swap(f, d, total) {
  const job = clean(d.url, total);
  f.mode = 'swap'; f.job = job;
  let offset = 0;
  for (const c of f.chunks) { job.feed(offset, c); offset += c.length; }
  const release = job.hold();
  let gone = false, stopReading = () => {};
  f.leave = () => { gone = true; stopReading(); release(); };
  // A cached job replays at once, so start reading only once the reply has started.
  f.onStart = () => {
    if (gone) return;
    stopReading = job.read({
      data: (part) => write(f, part),
      end: () => { countCleaned(d.tabId); close(f); },
      fail: (err) => {
        if (!err.message.startsWith('nobody')) console.error('[voice-only] failed:', d.url, err);
        if (f.wrote <= job.headLength && f.chunks) fallBack(f); else close(f);
      },
    });
  };
  if (f.started) f.onStart();
}

browser.webRequest.onBeforeRequest.addListener((d) => {
  if ((d.type === 'media' || hasAudioExtension(d.url)) && wanted(d)) openFilter(d);
  return {};
}, ALL, ['blocking']);

// The decision: only full (200) or cached (304) audio replies are cleaned and swapped.
browser.webRequest.onHeadersReceived.addListener((d) => {
  let f = filters.get(d.requestId);
  const header = (n) => d.responseHeaders.find((h) => h.name.toLowerCase() === n)?.value;
  const ok = wanted(d) && (d.statusCode === 200 || d.statusCode === 304)
    && isAudioResponse(d.url, header('content-type'));
  if (!ok) { if (f) letThrough(f); return {}; }
  if (!f) {
    // Audio we did not expect from the URL (e.g. a fetch with no file extension).
    try { f = openFilter(d); } catch (err) { console.warn('[voice-only] cannot filter late:', err.message); return {}; }
  }
  // The body keeps the server's length; when it is not known up front (compressed,
  // chunked, a 304), the whole file is read before cleaning starts.
  const encoded = (header('content-encoding') || 'identity').toLowerCase() !== 'identity';
  const length = encoded || d.statusCode !== 200 ? 0 : Number(header('content-length')) || 0;
  swap(f, d, length);

  // The body keeps its type and length (see the top of this file); only stop the
  // player from asking for byte ranges of it later.
  const headers = d.responseHeaders.filter((h) => h.name.toLowerCase() !== 'accept-ranges');
  headers.push({ name: 'Accept-Ranges', value: 'none' });
  return { responseHeaders: headers };
}, ALL, ['blocking', 'responseHeaders']);

// Requests that end without headers (blocked, failed) free their entry.
const forget = (d) => { filters.get(d.requestId)?.leave(); filters.delete(d.requestId); };
browser.webRequest.onErrorOccurred.addListener(forget, ALL);

// Load the chosen model early so the first file waits less.
browser.storage.local.get(DEFAULT_SETTINGS).then((s) =>
  (s.engine === 'deepfilternet' ? getDeepFilter() : getSpleeter())
    .catch((e) => console.error('[voice-only] model load failed:', e)));
