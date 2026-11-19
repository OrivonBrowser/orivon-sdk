#!/bin/sh
# Builds the component and transpiles it for the browser. Every path comes from the environment.
#
# Required: ORIVON_JCO_DIR, a folder that holds the jco library (README.md says how to make it), and OUT_DIR, where names.wasm and
#           names.p2/ are written: site/logic for this project's own site.
# Optional: RUSTUP_HOME and CARGO_HOME, where your Rust toolchain lives (default: rustup's own places under $HOME), and
#           CARGO_TARGET_DIR (default: target/ beside this script).
set -eu
: "${ORIVON_JCO_DIR:?set ORIVON_JCO_DIR}"
: "${OUT_DIR:?set OUT_DIR}"
HERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
export RUSTUP_HOME="${RUSTUP_HOME:-$HOME/.rustup}"
export CARGO_HOME="${CARGO_HOME:-$HOME/.cargo}"
export PATH="$CARGO_HOME/bin:$PATH"
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$HERE/target}"
( cd "$HERE" && cargo build --release --target wasm32-wasip2 )
mkdir -p "$OUT_DIR"
cp "$CARGO_TARGET_DIR/wasm32-wasip2/release/names_component.wasm" "$OUT_DIR/names.wasm"
rm -rf "$OUT_DIR/names.p2"
node "$HERE/transpile.mjs" "$OUT_DIR/names.wasm" "$OUT_DIR/names.p2" names
echo "build.sh: names.wasm and names.p2/ written under $OUT_DIR"
