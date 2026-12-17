# Third-party code and models

Everything below is used unmodified, except `df/df.js` (see DeepFilterNet).

| Part | Files in the add-on | License | Source |
|---|---|---|---|
| DeepFilterNet3 engine (libDF, built to WebAssembly) and model | `df/df.js`, `df/df_bg.wasm`, `model/DeepFilterNet3_onnx.tar.gz` | MIT or Apache-2.0: `DeepFilterNet-MIT.txt`, `DeepFilterNet-Apache-2.0.txt` | https://github.com/Rikorose/DeepFilterNet (commit 7b14b895fe7fc42cab72b4a4c1e49c982bd6404b), built by `build-wasm.sh`. In `df/df.js` one line of the generated glue is replaced so it never builds a function from a string. |
| Spleeter 2stems models (ONNX fp16 export by sherpa-onnx) | `model/spleeter/vocals.fp16.onnx`, `model/spleeter/accompaniment.fp16.onnx` | MIT: `Spleeter-MIT.txt` | https://github.com/deezer/spleeter, export: https://github.com/k2-fsa/sherpa-onnx/releases/tag/source-separation-models |
| onnxruntime-web 1.31.1 | `ort/*` | MIT: `onnxruntime-MIT.txt` | https://www.npmjs.com/package/onnxruntime-web/v/1.31.1 (`dist/`) |
| lamejs (@breezystack/lamejs 1.2.7), mp3 encoder | `lame/lamejs.js` | LGPL-3.0: `LGPL-3.0.txt`, `GPL-3.0.txt` | https://www.npmjs.com/package/@breezystack/lamejs/v/1.2.7, https://github.com/zhuker/lamejs, based on LAME (https://lame.sourceforge.io) |
| mpg123-decoder 1.0.3, mp3 decoder | `mpeg/*` | MIT (`wasm-audio-decoders-MIT.txt`); the libmpg123 code inside it: LGPL-2.1 (`LGPL-2.1.txt`) | https://www.npmjs.com/package/mpg123-decoder/v/1.0.3, https://github.com/eshaz/wasm-audio-decoders, https://www.mpg123.de |

The LGPL libraries are separate files loaded as they are, so they can be replaced
with other builds of the same version.
