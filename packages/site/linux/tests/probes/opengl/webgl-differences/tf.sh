#!/bin/sh
# tf.sh <out>: tf.c, as es3.sh does with es3.c.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd)
WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no "$ORIVON_KIT/toolchain/bin/wasixcc" -O1 -w -I"$ORIVON_PREFIX/include" "$here/tf.c" -L"$ORIVON_PREFIX/lib" -lEGL -lGLESv2 -lwayland-egl -lwayland-client -lffi -lm -o "$out/tf.wasm"
gcc -O1 -w "$here/tf.c" -o "$out/tf.linux" -lEGL -lGLESv2
EGL_PLATFORM=surfaceless timeout 60 "$out/tf.linux" > "$out/linux.txt"
echo '[{"type":"expect","text":"end","limit":60000}]' > "$out/end.json"
bash "$here/../../run-one.sh" "$out/tf.wasm" --script "$out/end.json" --timeout 120 --size 400x300 --out "$out/tab" > "$out/tab.log" 2>&1 || true
diff "$out/linux.txt" "$out/tab/output.txt" && echo "ok gl.tf" || echo "not ok gl.tf"
