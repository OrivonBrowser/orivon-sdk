#!/bin/bash
# run.sh: builds scenes.c for this machine (Mesa, no display) and for a tab, runs both, compares. Needs the C library's
# scripts/env.sh sourced, the libraries installed under $DEPS (build.sh fork $DEPS), and C_LIBRARY naming the C library's tree.
set -eu
here=$(cd "$(dirname "$0")" && pwd); root=$here/../..; out=${OUT:-$(mktemp -d)}; deps=${DEPS:?}
export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no
gcc -O1 "$here/scenes.c" -o "$out/scenes.linux" -lEGL -lGLESv2 -lm
for f in nowayland link; do wasixcc -c -O2 -I"$deps/include" -I"$root/gpu/gl" -I"$root/gpu" "$here/$f.c" -o "$out/$f.o"; done
wasixcc -O1 -I"$deps/include" "$here/scenes.c" "$out"/{nowayland,link}.o -L"$deps/lib" -lEGL -lGLESv2 -lm -o "$out/scenes.wasm"
chmod -R a+rX "$out"; [ "$(id -u)" != 0 ] || chown -R orv "$out"
(cd "${C_LIBRARY:?}" && timeout -k 5 100 bash libc/test.sh --run "$out" env EGL_PLATFORM=surfaceless ./scenes.linux) > "$out/linux.txt"
timeout -k 5 200 node "$here/run.mjs" "$out/scenes.wasm" > "$out/tab.txt"
node "$here/compare.mjs" "$out/linux.txt" "$out/tab.txt"
# A running frame asks nothing: fifty frames send the questions that one does.
wasixcc -O1 -I"$deps/include" "$here/asks.c" "$out"/{nowayland,link}.o -L"$deps/lib" -lEGL -lGLESv2 -o "$out/asks.wasm"
chmod -R a+rX "$out"
asked () { timeout -k 5 100 node "$here/run.mjs" "$out/asks.wasm" 120000 "$1" > "$out/asks-$1.txt" 2>&1; grep -c '^display: gets' "$out/asks-$1.txt"; }
one=$(asked 1) fifty=$(asked 50)
# And the error of a draw of a running frame is there after its swap.
grep -q '^late 0500' "$out/asks-50.txt"
echo "questions: $one for one frame, $fifty for fifty"
[ "$one" = "$fifty" ]
