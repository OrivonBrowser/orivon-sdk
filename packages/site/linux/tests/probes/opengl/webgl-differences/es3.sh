#!/bin/sh
# es3.sh <out>: es3.c on this computer (Mesa) and in Orivon, line by line. ORIVON_BUILD=eh variables, ORIVON_PREFIX with
# the OpenGL libraries, ORIVON_KIT, ORIVON a built browser.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd)
WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no "$ORIVON_KIT/toolchain/bin/wasixcc" -O1 -w -I"$ORIVON_PREFIX/include" "$here/es3.c" -L"$ORIVON_PREFIX/lib" -lEGL -lGLESv2 -lwayland-egl -lwayland-client -lffi -lm -o "$out/es3.wasm"
gcc -O1 -w "$here/es3.c" -o "$out/es3.linux" -lEGL -lGLESv2
EGL_PLATFORM=surfaceless timeout 60 "$out/es3.linux" > "$out/linux.txt"
echo '[{"type":"expect","text":"end","limit":60000}]' > "$out/end.json"
bash "$here/../../run-one.sh" "$out/es3.wasm" --script "$out/end.json" --timeout 120 --size 400x300 --out "$out/tab" > "$out/tab.log" 2>&1 || true
diff "$out/linux.txt" "$out/tab/output.txt" && echo "ok gl.es3" || echo "not ok gl.es3"
