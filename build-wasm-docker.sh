#!/usr/bin/env bash
# Builds the DeepFilterNet engine with build-wasm.sh inside a pinned Linux image
# (build/Dockerfile), so the only thing needed is Docker. The result goes to ./df,
# or to the folder given as the first argument.
# Usage: ./build-wasm-docker.sh [output-folder]
set -euo pipefail
EXT="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mkdir -p "${1:-$EXT/df}" && cd "${1:-$EXT/df}" && pwd)"
docker build -t music-remover-wasm "$EXT/build"
docker run --rm \
  -v "$EXT":/ext:ro -v "$OUT":/out -e DF_OUT=/out -e DFN_SRC=/tmp/DeepFilterNet \
  music-remover-wasm /ext/build-wasm.sh
