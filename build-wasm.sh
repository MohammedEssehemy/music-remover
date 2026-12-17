#!/usr/bin/env bash
# Builds the DeepFilterNet engine (libDF) to WebAssembly and copies it into ./df.
# Pinned so the result matches the shipped df/df_bg.wasm: DeepFilterNet commit,
# Cargo.lock (build/DeepFilterNet-Cargo.lock), Rust 1.94.0 and wasm-pack 0.15.1.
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

SRC="$EXT/.build/DeepFilterNet"
[ -d "$SRC" ] || git clone https://github.com/Rikorose/DeepFilterNet.git "$SRC"
cd "$SRC"
git fetch --quiet origin "$DFN_COMMIT" 2>/dev/null || true
git checkout --quiet --force "$DFN_COMMIT"
cp "$EXT/build/DeepFilterNet-Cargo.lock" Cargo.lock
RUSTFLAGS='-C target-feature=+simd128' wasm-pack build libDF --target web --release -- --no-default-features --features wasm

mkdir -p "$EXT/df"
cp libDF/pkg/df_bg.wasm "$EXT/df/"
# The generated glue can build a function from a string (a fallback to find the global
# object, never reached in a browser). Replace it, so the add-on has no eval at all.
sed 's/const ret = new Function(getStringFromWasm0(arg0, arg1));/const ret = function () { return globalThis; }; \/\/ replaces a Function built from a string/' \
  libDF/pkg/df.js > "$EXT/df/df.js"
grep -q 'new Function' "$EXT/df/df.js" && { echo "df.js still has new Function"; exit 1; }
shasum -a 256 "$EXT/df/df.js" "$EXT/df/df_bg.wasm"
echo "Done."
