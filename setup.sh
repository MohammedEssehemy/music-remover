#!/usr/bin/env bash
# Fetches what the add-on needs besides the DeepFilterNet engine (see build-wasm.sh):
# - onnxruntime-web (WebAssembly build) into ./ort, to run Spleeter
# - the Spleeter 2stems fp16 models (ONNX export by the sherpa-onnx project) into ./model/spleeter
# - lamejs (mp3 encoder) into ./lame: the cleaned audio goes back to the page as mp3
# - mpg123-decoder (WebAssembly mp3 decoder) into ./mpeg: decodes the file as it downloads
set -euo pipefail
EXT="$(cd "$(dirname "$0")" && pwd)"
ORT_VERSION=1.31.1
LAME_VERSION=1.2.7
MPG123_VERSION=1.0.3
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

cd "$TMP"
npm pack --silent "onnxruntime-web@$ORT_VERSION" >/dev/null
tar xzf onnxruntime-web-*.tgz
mkdir -p "$EXT/ort"
cp package/dist/ort.wasm.min.mjs package/dist/ort-wasm-simd-threaded.mjs package/dist/ort-wasm-simd-threaded.wasm "$EXT/ort/"
# Drop the source map link: the map is not shipped, and Firefox reports it as an error.
sed -i.bak '/sourceMappingURL=/d' "$EXT/ort/ort.wasm.min.mjs" && rm "$EXT/ort/ort.wasm.min.mjs.bak"
cp package/README.md "$EXT/ort/README-onnxruntime-web.md" # MIT license, named in package.json

npm pack --silent "@breezystack/lamejs@$LAME_VERSION" >/dev/null
mkdir lame && tar xzf breezystack-lamejs-*.tgz -C lame
mkdir -p "$EXT/lame"
cp lame/package/dist/lamejs.js "$EXT/lame/lamejs.js"
cp lame/package/LICENSE* "$EXT/lame/" 2>/dev/null || echo "lamejs is LGPL-3.0" > "$EXT/lame/LICENSE"

npm pack --silent "mpg123-decoder@$MPG123_VERSION" >/dev/null
mkdir mpeg && tar xzf mpg123-decoder-*.tgz -C mpeg
mkdir -p "$EXT/mpeg"
cp mpeg/package/dist/mpg123-decoder.min.js mpeg/package/dist/mpg123-decoder.min.js.map "$EXT/mpeg/" # MIT, (c) Ethan Halsall

curl -fsSL -o spleeter.tar.bz2 \
  https://github.com/k2-fsa/sherpa-onnx/releases/download/source-separation-models/sherpa-onnx-spleeter-2stems-fp16.tar.bz2
tar xjf spleeter.tar.bz2
mkdir -p "$EXT/model/spleeter"
cp sherpa-onnx-spleeter-2stems-fp16/vocals.fp16.onnx sherpa-onnx-spleeter-2stems-fp16/accompaniment.fp16.onnx "$EXT/model/spleeter/"

ls -la "$EXT/ort" "$EXT/model/spleeter" "$EXT/lame" "$EXT/mpeg"
echo "Done."
