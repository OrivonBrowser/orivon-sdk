#!/bin/bash
# run.sh <folder of the built eh archives> <folder of the released ones> <out>: what the eh archives hold, how they differ from
# the released ones, and programs built from them as a developer builds, downloading from the folder into an empty cache.
# Needs: SDK (orivon-sdk.js of a checkout whose downloads.json was written from the folder), L (its packages/site/linux),
# LLVM (a folder with llvm-nm and llvm-ar), ORIVON_LINUX_CACHE (empty).
set -u
here=$(cd "$(dirname "$0")" && pwd); built=$(cd "${1:?folder of the built archives}" && pwd); released=$(cd "${2:?folder of the released ones}" && pwd)
out=${3:?a folder for what is made}; mkdir -p "$out"; export ORIVON_LINUX_FROM=$built
bash "$here/contents.sh" "$built"
for a in "$built"/orivon-linux-libs-*-eh.tar.xz; do node "$here/cmp.mjs" "$released/$(basename "$a")" "$a" > "$out/cmp-$(basename "$a" .tar.xz).txt" && head -1 "$out/cmp-$(basename "$a" .tar.xz).txt"; done
ORIVON_BUILD=eh node "$SDK" linux setup base gl libgl vulkan qt6 > "$out/setup.log" 2>&1 || { echo "not ok stranger-download $(tail -1 "$out/setup.log")"; exit 1; }
echo "ok stranger-download"
chmod -R a+rwX "$ORIVON_LINUX_CACHE" "$out"
eval "$(ORIVON_BUILD=eh node "$SDK" linux env)"
runs () { timeout -k 5 60 "$L/../../../node_modules/.bin/wasix-run" "$1"; }
orivon-cc "$here/nurbs.c" $(orivon-pkg-config --static --libs glu) -o "$out/nurbs.wasm" && runs "$out/nurbs.wasm" || echo "not ok libgl-glu-nurbs-links"
orivon-cc "$here/../../vulkan/programs/opened.c" $(orivon-pkg-config --static --libs vulkan) -o "$out/opened.wasm" && runs "$out/opened.wasm" || echo "not ok vulkan-wraps-dlopen"
cmake -S "$here/qtfeat" -B "$out/qtfeat" -DCMAKE_TOOLCHAIN_FILE="$L/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
  -DCMAKE_PROJECT_INCLUDE="$L/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DPKG_CONFIG_ARGN=--static -DCMAKE_SKIP_RPATH=ON > "$out/qtfeat.log" 2>&1 &&
  cmake --build "$out/qtfeat" --parallel 2 >> "$out/qtfeat.log" 2>&1 || { echo "not ok qtfeat-build $(grep -m3 -i error "$out/qtfeat.log")"; exit 1; }
echo "ok qtfeat-build"
chmod -R a+rwX "$out"
bash "$here/../../run-one.sh" "$out/qtfeat/qtfeat.wasm" --script "$here/qtfeat.json" --size 800x600 --out "$out/qtfeat-tab" > "$out/qtfeat.orun" 2>&1
grep -hE '^(ok|not ok|scheme) ' "$out/qtfeat-tab/output.txt" || { echo "not ok qtfeat-run"; tail -c 500 "$out/qtfeat.orun"; }
wayland-scanner private-code "$ORIVON_PREFIX/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml" "$out/own-xdg-shell.c"
# QtBase alone: the link reaches the browser (a log line, since the runner drops its output when a clicked program is still
# running at the end), and a change to dark reaches a running program.
cmake -S "$here/qtbase" -B "$out/qtbase" -DCMAKE_TOOLCHAIN_FILE="$L/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
  -DCMAKE_PROJECT_INCLUDE="$L/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DPKG_CONFIG_ARGN=--static -DCMAKE_SKIP_RPATH=ON -DOWN_TABLES="$out/own-xdg-shell.c" > "$out/qtbase.log" 2>&1 &&
  cmake --build "$out/qtbase" --parallel 2 >> "$out/qtbase.log" 2>&1 || { echo "not ok qtbase-build"; exit 1; }
chmod -R a+rwX "$out"
bash "$here/../../run-one.sh" "$out/qtbase/qtbasefeat.wasm" --script "$here/qtbase.json" --size 800x600 --out "$out/qtbase-tab" > "$out/qtbase.orun" 2>&1
grep -q 'https://example.org/from-qt' "$out/qtbase.orun" && echo "ok qt-openurl" || echo "not ok qt-openurl"
bash "$here/../../run-one.sh" "$out/qtbase/qtbasefeat.wasm" --script "$here/qtdark.json" --size 800x600 --out "$out/qtdark-tab" > "$out/qtdark.orun" 2>&1
grep -E '^(scheme|palette) ' "$out/qtdark-tab/output.txt"
