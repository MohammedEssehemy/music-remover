#!/usr/bin/env bash
# Builds the DeepFilterNet engine (libDF) to WebAssembly and copies it into ./df.
# Pinned: DeepFilterNet commit, Cargo.lock (build/DeepFilterNet-Cargo.lock), Rust 1.94.0
# and wasm-pack 0.15.1. The shipped df/ files come from ./build-wasm-docker.sh, which
# runs this in a pinned Linux image and reproduces them exactly; run directly on macOS
# it makes a working but not identical file (wasm-pack's macOS tools differ).
set -euo pipefail
EXT="$(cd "$(dirname "$0")" && pwd)"
DFN_COMMIT=7b14b895fe7fc42cab72b4a4c1e49c982bd6404b
RUST_VERSION=1.94.0
WASM_PACK_VERSION=0.15.1

export PATH="$HOME/.cargo/bin:$PATH" # where rustup and cargo install put things
command -v rustup >/dev/null || { echo "Install Rust first: https://rustup.rs (or: brew install rustup && rustup-init -y)"; exit 1; }
rustup toolchain install "$RUST_VERSION" --profile minimal --target wasm32-unknown-unknown
export RUSTUP_TOOLCHAIN="$RUST_VERSION"
[ "$(wasm-pack --version 2>/dev/null)" = "wasm-pack $WASM_PACK_VERSION" ] || cargo install wasm-pack --version "$WASM_PACK_VERSION" --locked

SRC="${DFN_SRC:-$EXT/.build/DeepFilterNet}" # where the DeepFilterNet source is checked out
OUT="${DF_OUT:-$EXT/df}"                    # where df.js and df_bg.wasm go
[ -d "$SRC" ] || git clone https://github.com/Rikorose/DeepFilterNet.git "$SRC"
cd "$SRC"
git fetch --quiet origin "$DFN_COMMIT" 2>/dev/null || true
git checkout --quiet --force "$DFN_COMMIT"
cp "$EXT/build/DeepFilterNet-Cargo.lock" Cargo.lock
# Rust writes source paths into panic messages. Map the machine's own paths (the cargo
# home with the crates, and this checkout) to fixed names, so the result is the same on
# every machine and holds no local user or folder names.
CARGO_DIR="$(cd "${CARGO_HOME:-$HOME/.cargo}" && pwd)"
export RUSTFLAGS="-C target-feature=+simd128 --remap-path-prefix=$CARGO_DIR=/cargo --remap-path-prefix=$(pwd)=/DeepFilterNet"
wasm-pack build libDF --target web --release -- --no-default-features --features wasm

mkdir -p "$OUT"
cp libDF/pkg/df_bg.wasm "$OUT/"
# The generated glue can build a function from a string (a fallback to find the global
# object, never reached in a browser). Replace it, so the add-on has no eval at all.
sed 's/const ret = new Function(getStringFromWasm0(arg0, arg1));/const ret = function () { return globalThis; }; \/\/ replaces a Function built from a string/' \
  libDF/pkg/df.js > "$OUT/df.js"
grep -q 'new Function' "$OUT/df.js" && { echo "df.js still has new Function"; exit 1; }
sha256sum "$OUT/df.js" "$OUT/df_bg.wasm" 2>/dev/null || shasum -a 256 "$OUT/df.js" "$OUT/df_bg.wasm"
echo "Done."
