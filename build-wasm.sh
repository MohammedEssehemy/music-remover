#!/usr/bin/env bash
# Builds the official DeepFilterNet engine (libDF) to WebAssembly and copies it into ./df
set -euo pipefail
EXT="$(cd "$(dirname "$0")" && pwd)"
export PATH="$HOME/.cargo/bin:$PATH" # where `cargo install wasm-pack` puts it
command -v rustup >/dev/null || { echo "Install Rust first: brew install rustup && rustup-init -y && source ~/.cargo/env"; exit 1; }
rustup target add wasm32-unknown-unknown
command -v wasm-pack >/dev/null || cargo install wasm-pack
SRC="$EXT/.build/DeepFilterNet"
[ -d "$SRC" ] || git clone --depth 1 https://github.com/Rikorose/DeepFilterNet.git "$SRC"
cd "$SRC"
RUSTFLAGS='-C target-feature=+simd128' wasm-pack build libDF --target web --release -- --no-default-features --features wasm
mkdir -p "$EXT/df"
cp libDF/pkg/df.js libDF/pkg/df_bg.wasm "$EXT/df/"
ls -la "$EXT/df"
echo "Done. Now load the extension in Firefox."
