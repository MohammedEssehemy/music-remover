// Notices which other hosts a page gets its audio from: audio and video files it
// loads, and large frames (a book or video player) from another host. It reads only
// addresses, never content. On a site that is switched on it reports new hosts to the
// background, which offers them in the popup for the user to allow. The popup also runs
// it once on the current page (activeTab) before a site is switched on, to show what
// switching on would ask for; its result there is the list below.
// eslint-disable-next-line no-unused-vars
var musicRemoverSources = window.musicRemoverSources || (window.musicRemoverSources = (() => {
  const AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i;
  const found = new Map(); // host -> 'audio' | 'player'

  function add(url, kind) {
    let u;
    try { u = new URL(url, location.href); } catch { return; }
    if (!/^https?:$/.test(u.protocol) || u.hostname === location.hostname) return;
    if (found.get(u.hostname) === 'audio' || found.get(u.hostname) === kind) return;
    found.set(u.hostname, kind);
    browser.runtime.sendMessage({ type: 'sourceHost', host: u.hostname, kind }).catch(() => {});
  }
  const isAudio = (url) => { try { return AUDIO.test(new URL(url, location.href).pathname); } catch { return false; } };

  // Files the page has loaded: audio by extension, or anything a media element loaded.
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.initiatorType === 'audio' || e.initiatorType === 'video' || isAudio(e.name)) add(e.name, 'audio');
      }
    }).observe({ type: 'resource', buffered: true });
  } catch { /* no resource timing here */ }

  // Media elements as they start playing (also catches streams resource timing misses).
  document.addEventListener('play', (e) => { if (e.target.currentSrc) add(e.target.currentSrc, 'audio'); }, true);

  // Frames big enough to be a player; small or hidden ones are usually ads or trackers.
  function scanFrames() {
    for (const f of document.querySelectorAll('iframe[src]')) {
      const r = f.getBoundingClientRect();
      if (r.width >= 200 && r.height >= 120) add(f.src, 'player');
    }
  }
  let timer = 0; // measuring frames costs a layout, so at most twice a second
  const soon = () => { timer ||= setTimeout(() => { timer = 0; scanFrames(); }, 500); };
  scanFrames();
  new MutationObserver(soon).observe(document, { childList: true, subtree: true });
  addEventListener('load', soon);

  return { list: () => [...found].map(([host, kind]) => ({ host, kind })) };
})());
musicRemoverSources.list();
