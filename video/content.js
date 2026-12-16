// Cleans the sound of videos on sites where the add-on is on, live, with DeepFilterNet3
// in an AudioWorklet. (Audio files are cleaned on the network instead; see background.js.)
(() => {
  if (window.__voiceOnlyVideo) return;
  window.__voiceOnlyVideo = true;

  const config = browser.runtime.sendMessage({ type: 'videoConfig' }).catch(() => null);
  const attached = new WeakSet();
  let engine = null; // Promise of { ctx, newNode }

  const bytes = async (path) => (await fetch(browser.runtime.getURL(path))).arrayBuffer();

  // One AudioContext per page, at the model's rate. The worklet and the model are
  // loaded before any video is routed through it, so the ~0.6 s model start-up never
  // interrupts the sound.
  function getEngine(atten) {
    engine ??= (async () => {
      const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'playback' });
      await ctx.audioWorklet.addModule(browser.runtime.getURL('video/worklet.js'));
      const [wasm, model] = await Promise.all([bytes('df/df_bg.wasm'), bytes('model/DeepFilterNet3_onnx.tar.gz')]);
      const newNode = () => new Promise((resolve, reject) => {
        const node = new AudioWorkletNode(ctx, 'voice-only', {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
          // Firefox: data handed to the page's audio thread must belong to the page.
          processorOptions: cloneInto({ wasm, model, atten }, window),
        });
        node.onprocessorerror = (e) => reject(new Error(`worklet failed: ${e.message || e}`));
        node.port.onmessage = ({ data }) => { if (data.ready) resolve(node); };
      });
      return { ctx, newNode };
    })();
    engine.catch(() => { engine = null; });
    return engine;
  }

  // A video's sound can be read only if it is ours to read: same origin, a blob: or
  // MediaSource stream (YouTube and most players), or loaded with CORS. Otherwise the
  // browser would give the audio graph silence, so such videos are left alone.
  function readable(v) {
    const src = v.currentSrc || v.src;
    if (!src || src.startsWith('blob:') || src.startsWith('data:') || v.srcObject) return true;
    try { return new URL(src, location.href).origin === location.origin || v.crossOrigin != null; } catch { return false; }
  }

  async function attach(v) {
    if (attached.has(v)) return;
    const c = await config;
    if (!c?.on || !readable(v)) return;
    attached.add(v);
    try {
      const { ctx, newNode } = await getEngine(c.atten);
      // Routing the video through a context that cannot play (autoplay rules) would
      // mute it for good, so make sure it runs first.
      await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1000))]);
      if (ctx.state !== 'running') throw new Error(`audio blocked (${ctx.state})`);
      const node = await newNode();
      const source = ctx.createMediaElementSource(v); // from here the sound goes through us
      source.connect(node).connect(ctx.destination);
      console.info('[voice-only] cleaning this video\'s sound live');
    } catch (err) {
      attached.delete(v);
      console.warn('[voice-only] video left as it is:', err.message);
    }
  }

  // Suspend the audio thread while no video plays, so it costs nothing.
  const anyPlaying = () => [...document.querySelectorAll('video')].some((v) => attached.has(v) && !v.paused);
  document.addEventListener('play', (e) => {
    const v = e.target;
    if (v?.localName !== 'video') return;
    if (attached.has(v)) engine?.then(({ ctx }) => ctx.resume()).catch(() => {});
    else attach(v);
  }, true);
  document.addEventListener('pause', () => {
    if (!anyPlaying()) engine?.then(({ ctx }) => ctx.suspend()).catch(() => {});
  }, true);
  // A video that was already playing when the page script ran.
  for (const v of document.querySelectorAll('video')) if (!v.paused) attach(v);
})();
