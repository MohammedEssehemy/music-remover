# Notes for the reviewer

`./sign.sh` sends the short notes below as the version's notes to the reviewer
(AMO takes 3000 characters at most), with the source archive made by
`./make-source.sh`, which holds this whole file. When submitting by hand, paste the
short notes into "Notes to Reviewer" and upload that archive.

---

## Short notes (sent with each version, 3000 characters at most)

Music Remover removes background music from speech, fully on-device (Spleeter and
DeepFilterNet3 in WebAssembly). Off on every site until the user switches one on.
Full notes, with checksums and build details: store/reviewer-notes.md in the
source archive, also at
https://github.com/MohammedEssehemy/music-remover-firefox-addon/blob/main/store/reviewer-notes.md

Permissions
- At install: webRequest, webRequestBlocking, storage, activeTab. No host access.
- Hosts are optional permissions, asked from a click in the popup: switching a site
  on asks for that site and its subdomains, plus the exact hosts its audio comes
  from (a CDN, a book player in a frame), shown first and untickable. discover.js
  finds them by reading addresses only. Switching the site off gives the access
  back. The all-hosts pattern in optional_permissions is asked for only if the user
  picks "On for all sites".
- Requests are touched only when the top-level page is on a switched-on site.

What it does
- mp3 replies on enabled sites: webRequest.filterResponseData, decoded
  (mpg123-decoder), Spleeter via onnxruntime-web, re-encoded (lamejs) while they
  download.
- Videos: video/content.js routes video elements through an AudioWorklet running
  DeepFilterNet3. Scripts are registered with contentScripts.register for the
  allowed sites only.
- No remote code, no network requests of its own, no data collection.

Third-party code, unmodified from npm (sha256 table in the full notes; ./setup.sh
fetches them): onnxruntime-web 1.31.1 (readable ort.wasm.mjs), @breezystack/lamejs
1.2.7, mpg123-decoder 1.0.3. Models: sherpa-onnx Spleeter fp16, DeepFilterNet3.
The linter warning (dynamic import in ort.wasm.mjs) is onnxruntime loading its own
glue from the add-on folder.

Built from source: df/df.js and df/df_bg.wasm (DeepFilterNet, pinned commit,
Cargo.lock, Rust 1.94.0, wasm-pack 0.15.1). Run ./build-wasm-docker.sh /tmp/df
(Docker only) and compare with df/:
df_bg.wasm e879d359e8ce1a88ab15dcf8d1eeb9ddec74503b12db57db92ae9a87e20cef31
df.js 77c9d19904fe74d22546f4fbe269e2be3ae08b6c7579b213254fd184e0232bd8

How to test (no account needed)
1. In the source folder: python3 -m http.server -d test-page 8000, open
   localhost port 8000. Click the toolbar button: it lists 127.0.0.1 (second audio
   and player frame). Switch on, allow, reload, play: only the voice is left.
2. Real site: https://wahatalhekayat.com/book/cd78da74-05b6-4632-a625-1f02fe9af67e
   (it also offers online.fliphtml5.com, where the player and audio come from).

## Full notes

Music Remover removes background music from speech, fully on-device. It is off on
every site until the user switches a site on in the toolbar popup.

**Permissions**
- At install it asks for no access to websites: only webRequest,
  webRequestBlocking, storage and activeTab.
- Host access is requested per site, as optional permissions. The manifest's
  optional_permissions lists the pattern for all http and https hosts only so that
  any single host can be requested; it is never asked for unless the user picks
  "On for all sites". Requests come from a click in the popup or a Save in the
  settings page:
  - Switching a site on asks for that site with its subdomains (example.com and
    any subdomain of it) and, in the same prompt, the exact hosts its audio comes
    from (e.g. cdn.example.net only), which the user can untick. The patterns are
    built by sitePattern() and hostPattern() in lib.js.
  - Those hosts are found by `discover.js`: when the popup opens it runs once on the
    current tab through activeTab, and on switched-on sites it runs as a registered
    content script. It only reads addresses: audio files the page loaded (resource
    timing, by file extension or media initiator), media elements that start playing,
    and frames large enough to be a player. New hosts found later are offered in the
    popup ("+" on the toolbar button); nothing is requested without a click.
  - `release-players.js` runs once in the current tab (popup, through activeTab) when
    the user switches the add-on on or off there. It pauses and empties the page's
    audio and video players (not blob: streams), because Firefox otherwise lets the
    reloaded page reuse the audio an earlier player downloaded, with no request for
    the add-on to clean. It reads and sends nothing.
  - `settings.siteHosts` remembers which hosts belong to which site. Switching a site
    off gives back its access and its hosts' access (`pruneAccess()` in
    background.js), unless another switched-on site still needs them.
  - "On for all sites" (off by default) asks for all http and https hosts.
- Why the hosts: the audio usually comes from another host than the page (a CDN, or
  a book player in an iframe, e.g. online.fliphtml5.com on wahatalhekayat.com), and
  filterResponseData needs access to the file's host. Requests are only touched when
  the top-level page is on a site the user switched on (`wanted()` in background.js).

**What it does**
- Audio files: on enabled sites, mp3 replies are read with
  webRequest.filterResponseData, decoded, run through the Spleeter voice/music
  separation model (onnxruntime-web, WebAssembly) and re-encoded to mp3 while they
  download.
- Videos: a content script (video/content.js) routes <video> elements through an
  AudioWorklet running DeepFilterNet3 (WebAssembly). Like discover.js it is not in the
  manifest: the background registers both with contentScripts.register for the
  allowed sites only (`registerScripts()` in background.js). The worklet modules are
  listed in web_accessible_resources because the page's audio thread loads them.
- No remote code, no network requests of its own, no data collection. All models
  are bundled.

**Third-party files, unmodified** (sha256; `./setup.sh` fetches them again)

| File in the add-on | From | sha256 |
|---|---|---|
| `ort/ort.wasm.mjs` | npm onnxruntime-web 1.31.1, `dist/` (the readable build, not minified) | `7f2993187420fe105d93b8587f9a672514c3acfeab934485377f71af1e3766ef` |
| `ort/ort-wasm-simd-threaded.mjs` | same package (Emscripten output, published minified) | `30ed0b5cd1182ede931fea448afb567d4dc705ec957af09f108a2be5f770dac3` |
| `ort/ort-wasm-simd-threaded.wasm` | same package | `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d` |
| `lame/lamejs.js` | npm @breezystack/lamejs 1.2.7, `dist/lamejs.js` | `1c5f944911ccf2f6e29ab36c2e568363210ab16f50c0d76077060f40ecf91d28` |
| `mpeg/mpg123-decoder.min.js` | npm mpg123-decoder 1.0.3, `dist/` (published minified) | `c13a80f0455795eb0c8a1c7844fb5e567cf37acc00fdd3e1f3e6b89f7b4601ce` |
| `mpeg/mpg123-decoder.min.js.map` | same package, its source map | `67a2e85fbf2ff889fed02209343185b87a9f17c737e766adca1064b4c620e1b6` |
| `model/spleeter/vocals.fp16.onnx` | sherpa-onnx [spleeter-2stems-fp16](https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2) | `24cef84aedcd1fe87c0b743ef3370ad34dc1fabf6c9014d6128a75a538c7b668` |
| `model/spleeter/accompaniment.fp16.onnx` | same archive | `d14cea55793cc531a5875f5f4da08207d1c5ab9292e8e0099a104eecb014fcc0` |
| `model/DeepFilterNet3_onnx.tar.gz` | DeepFilterNet repository, `models/`, commit 7b14b895fe7fc42cab72b4a4c1e49c982bd6404b | `c94d91f70911001c946e0fabb4aa9adc37045f45a03b56008cb0c8244cb63616` |

**Built from source: `df/df_bg.wasm` and `df/df.js`** (DeepFilterNet, MIT/Apache-2.0)
- `build-wasm.sh` in the source archive pins the upstream commit
  (7b14b895fe7fc42cab72b4a4c1e49c982bd6404b), Cargo.lock
  (`build/DeepFilterNet-Cargo.lock`), Rust 1.94.0 and wasm-pack 0.15.1. It replaces one
  line of the generated df.js so it never uses the Function constructor.
- To reproduce the shipped files: `./build-wasm-docker.sh /tmp/df` (needs only
  Docker; the image, `build/Dockerfile`, is Debian bookworm with Rust 1.94.0 and
  wasm-pack 0.15.1). It writes `df.js` and `df_bg.wasm` to /tmp/df; compare them with
  `df/` in the add-on:
  `df_bg.wasm` sha256 `e879d359e8ce1a88ab15dcf8d1eeb9ddec74503b12db57db92ae9a87e20cef31`,
  `df.js` sha256 `77c9d19904fe74d22546f4fbe269e2be3ae08b6c7579b213254fd184e0232bd8`.
- Checked: three clean builds in that image (linux/arm64) gave these exact files.
  Build paths are mapped to fixed names (`--remap-path-prefix`), so the result does
  not depend on the folder or user. Not checked on x86-64 Linux, which we could not
  run here.
- Building on macOS (`./build-wasm.sh` directly, with rustup) gives a working but not
  identical file, because wasm-pack downloads macOS builds of wasm-bindgen and
  wasm-opt; the Docker build is the reference.

The linter's one warning (a dynamic `import()` in `ort/ort.wasm.mjs`,
`dynamicImportDefault`) is onnxruntime loading its own WebAssembly glue,
`ort/ort-wasm-simd-threaded.mjs`, from inside the add-on: background.js sets
`ort.env.wasm.wasmPaths` to `browser.runtime.getURL('ort/')`, and the extension's CSP
(`script-src 'self'`) blocks anything else.

Everything else (background.js, spleeter.js, lib.js, discover.js, release-players.js,
popup, options and
the video folder) is our
own, not minified.

**How to test**

With the local test page (in the source archive, no account, no outside site):
1. `python3 -m http.server -d test-page 8000`, then open http://localhost:8000
2. Play the audio: narration over music.
3. Click the toolbar button: it lists 127.0.0.1 (the second audio and the player
   frame come from there, like a CDN). Switch the site on; Firefox asks for localhost
   and 127.0.0.1. Press "Reload page to apply".
4. Play the audios again: only the voice is left; the badge counts the files. Play
   the video: its music is reduced live.
5. Switch the site off: the access to both hosts is given back (about:addons,
   Permissions).

The samples are a synthetic voice over generated music (`test-page/make-samples.sh`).

On a real site (no account needed):
1. Open https://wahatalhekayat.com/book/cd78da74-05b6-4632-a625-1f02fe9af67e
   (a children's story book with narration and background music).
2. Switch the site on as above (it also offers online.fliphtml5.com, where the book
   player and its audio come from), reload, and play a page of the book.
3. For video: switch on a video site (e.g. youtube.com) and play a video.
