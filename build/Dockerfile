# Linux image for build-wasm.sh: Rust 1.94.0 and wasm-pack 0.15.1, as pinned there.
FROM rust:1.94.0-bookworm
RUN rustup target add wasm32-unknown-unknown \
 && cargo install wasm-pack --version 0.15.1 --locked
