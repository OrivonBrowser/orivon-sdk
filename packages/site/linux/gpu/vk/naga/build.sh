#!/bin/sh
# build.sh <out.wasm>: the SPIR-V to WGSL translator, for the display Worker.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?where to write the .wasm}
target=${CARGO_TARGET_DIR:-$here/target}
rustup target list --installed | grep -qx wasm32-unknown-unknown || rustup target add wasm32-unknown-unknown
# A panic names the file it came from: the crates are named from their own folder, not from the home of whoever built it.
RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix ${CARGO_HOME:-$HOME/.cargo}=/cargo --remap-path-prefix $here=/naga" \
CARGO_TARGET_DIR=$target cargo build --manifest-path "$here/Cargo.toml" --release --locked --target wasm32-unknown-unknown -j2
mkdir -p "$(dirname "$out")"
cp "$target/wasm32-unknown-unknown/release/orivon_vk_naga.wasm" "$out"
