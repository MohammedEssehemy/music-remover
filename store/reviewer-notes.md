# Notes for the reviewer

`./sign.sh` sends everything below the line as the version's notes to the
reviewer, with the source archive made by `./make-source.sh`. When submitting by
hand instead, paste it into "Notes to Reviewer" and upload that archive.

---

Music Remover removes background music from speech, fully on-device. It is off on
every site until the user switches a site on in the toolbar popup.

**What it does**
- Audio files: on enabled sites, mp3 replies are read with
  webRequest.filterResponseData, decoded, run through the Spleeter voice/music
  separation model (onnxruntime-web, WebAssembly) and re-encoded to mp3 while they
  download. That is why it needs webRequest, webRequestBlocking and <all_urls>:
  the audio can come from any host the user's page uses (e.g. a CDN in an iframe).
- Videos: a content script (video/content.js, all frames) routes <video> elements
  on enabled sites through an AudioWorklet running DeepFilterNet3 (WebAssembly).
  The worklet modules are listed in web_accessible_resources because the page's
  audio thread loads them.
- No remote code, no network requests of its own, no data collection. All models
  are bundled.

**Compiled and third-party code**
- `df/df_bg.wasm` and `df/df.js`: DeepFilterNet (MIT/Apache-2.0), built from
  source by `build-wasm.sh` in the source archive. It pins the upstream commit
  (7b14b895fe7fc42cab72b4a4c1e49c982bd6404b), Cargo.lock
  (`build/DeepFilterNet-Cargo.lock`), Rust 1.94.0 and wasm-pack 0.15.1, and
  reproduces df_bg.wasm byte for byte (macOS arm64, checked). The script replaces
  one line of the generated df.js so it never uses the Function constructor.
  Requirements: rustup, git, and network access for crates.
  Run: `./build-wasm.sh`, then compare `df/df_bg.wasm` with the one in the add-on
  (sha256 e3b50339550c0740e7fd0cca7065d3edba285f29a1f947deaa0463df6c13e2de).
- Unmodified files from npm (run `./setup.sh` to fetch them again):
  - `ort/*`: onnxruntime-web 1.31.1 `dist/` (ort.wasm.min.mjs with its .map,
    ort-wasm-simd-threaded.mjs, ort-wasm-simd-threaded.wasm)
  - `lame/lamejs.js`: @breezystack/lamejs 1.2.7 `dist/lamejs.js`
  - `mpeg/*`: mpg123-decoder 1.0.3 `dist/mpg123-decoder.min.js` with its .map
- Models, unmodified:
  - `model/spleeter/*.onnx`: sherpa-onnx's fp16 export of Spleeter 2stems
    (https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2)
  - `model/DeepFilterNet3_onnx.tar.gz`: from the DeepFilterNet repository, same commit.
- Everything else (background.js, spleeter.js, lib.js, popup, options, video/*)
  is our own, not minified.

**How to test**
1. Open https://wahatalhekayat.com/book/cd78da74-05b6-4632-a625-1f02fe9af67e
   (a children's story book with narration and background music).
2. Click the toolbar button, switch the site on, press "Reload page to apply".
3. Play a page of the book: the narration plays without the music. The badge
   counts cleaned files.
4. For video: with a site switched on (e.g. youtube.com), play a video; the
   background music and noise are reduced live.
