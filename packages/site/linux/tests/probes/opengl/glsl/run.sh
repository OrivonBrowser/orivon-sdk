#!/bin/bash
# run.sh [case...]: the cases of gen.mjs built with the released kit and sets (libgl, eh) and for this computer against
# Mesa, both run (the tab by ../../run-one.sh) and compared case by case. OUT keeps what was made; LIBGL_PREFIX names a prefix
# whose libGL stands before the released one. Needs ORIVON_LINUX_CACHE, SDK (orivon-sdk.js) and gcc with libGL.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=${OUT:-$(mktemp -d)}; mkdir -p "$out"
node "$here/gen.mjs" > "$here/cases.h" || exit 1
eval "$(ORIVON_BUILD=eh node "${SDK:?}" linux env)"
export PKG_CONFIG=orivon-pkg-config
[ -n "${LIBGL_PREFIX:-}" ] && export ORIVON_PKG_CONFIG_LIBDIR="$LIBGL_PREFIX/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR"
orivon-cc -O1 "$here/glsl.c" $($PKG_CONFIG --static --cflags --libs gl) -lm -o "$out/glsl.wasm" || { echo "not ok glsl build"; exit 1; }
gcc -O1 "$here/glsl.c" -o "$out/glsl.linux" -lGL -lEGL || { echo "not ok glsl linux build"; exit 1; }
EGL_PLATFORM=surfaceless timeout -k 5 60 "$out/glsl.linux" "$@" > "$out/linux.txt" 2> "$out/linux.err"
echo '[{"type": "expect", "text": "done", "limit": 100000}]' > "$out/done.json"
chmod -R a+rwX "$out"
bash "$here/../../run-one.sh" "$out/glsl.wasm" "$@" --script "$out/done.json" --size 200x150 --timeout 120 --out "$out/tab" > "$out/orun.log" 2>&1
node "$here/../desktop/judge.mjs" "$out/linux.txt" "$out/tab/output.txt" glsl
