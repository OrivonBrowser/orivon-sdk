#!/bin/bash
# run.sh [probe...]: builds each Qt probe of this folder as a developer does and runs it in Orivon; one line a check.
# ENV: SDK, L, ORIVON, ORIVON_LINUX_CACHE as tests/orivon asks; QT_PREFIX, another prefix of the set qt6 to build against;
# OUT, the folder of builds and runs.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=${OUT:-${TMPDIR:-/tmp}/qt-probes}
[ $# -gt 0 ] || set -- $(cd "$here" && ls */CMakeLists.txt | cut -d/ -f1)
eval "$(ORIVON_BUILD=eh node "$SDK" linux env)"
[ -z "${QT_PREFIX:-}" ] || export ORIVON_PREFIX=$QT_PREFIX
for name in "$@"; do
  src=$here/$name; build=$out/build/$name
  { cmake -S "$src" -B "$build" -DCMAKE_TOOLCHAIN_FILE="$L/tool/cmake/qt.cmake" -DQT_HOST_PATH="$ORIVON_PREFIX/host/linux-x64" \
      -DCMAKE_PROJECT_INCLUDE="$L/tool/cmake/qt-wayland.cmake" -DCMAKE_BUILD_TYPE=Release -DPKG_CONFIG_ARGN=--static -DCMAKE_SKIP_RPATH=ON &&
    cmake --build "$build" --parallel 2; } > "$out/$name.build.log" 2>&1 || { echo "not ok $name build: $out/$name.build.log"; continue; }
  cp "$build/$name" "$out/$name.wasm"
  for steps in "$src"/*.json; do
    run=$(basename "$steps" .json)
    bash "$here/../run-one.sh" "$out/$name.wasm" --script "$steps" --size 800x600 --out "$out/run/$name-$run" > /dev/null 2>&1
    # The lines the program must say, in this order.
    want=$src/$run.expected
    if [ "$(grep -xF -f "$want" "$out/run/$name-$run/output.txt" 2> /dev/null)" = "$(cat "$want")" ]; then echo "ok $name $run"
    else echo "not ok $name $run: $out/run/$name-$run/output.txt"; fi
  done
done
