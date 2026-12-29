#!/bin/bash
# pentobi.sh linux|wasm|data: Pentobi 27.1 (GPL-3.0-or-later), the board game Blokus, made of Qt Quick; its source
# unchanged, against the Qt of libs/ (qttools.sh linux too, for its translations; rsvg-convert and msgfmt on this
# computer). linux builds beside the reference Qt, wasm into $W/dist/pentobi. Start it with --desktop.
. "$(dirname "$0")/../libs/qt-common.sh"
step=${1:?linux|wasm|data}
V=27.1 SUM=8fc89a3e0d8edf88bb13c01e00c8433a17188ae99eb1fd7a6a8b667e80ffe0ec
dist=${DIST_DIR:-$W/dist}/pentobi

source_of () {
  fetch "https://codeload.github.com/enz/pentobi/tar.gz/refs/tags/v$V" "$SUM" "pentobi-$V.tar.gz"
  chmod -R a+rX "$OUT/src/pentobi-$V"
}
build () { # build <linux|wasm>
  local side=$1 dir=$OUT/programs-$1/pentobi args
  source_of; mkdir -p "$dir"; own "$OUT/programs-$side" "$dir"
  args="-DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER_LAUNCHER=ccache"
  if [ "$side" = linux ]; then
    sandbox "$dir" sh -c "export CCACHE_DIR='$CCACHE_DIR'; '$QT_HOST/bin/qt-cmake' -S '$OUT/src/pentobi-$V' -B build -G Ninja $args -DCMAKE_CXX_STANDARD_LIBRARIES=-lwayland-egl > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
  else
    cross_toolchain "$dir"; own "$dir"
    sandbox "$dir" sh -c "$(cross_env "$dir"); cmake -S '$OUT/src/pentobi-$V' -B build -G Ninja $args -DCMAKE_TOOLCHAIN_FILE='$dir/toolchain.cmake' -DQT_HOST_PATH='$QT_HOST' -DCMAKE_PREFIX_PATH='$DEPS/eh' > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
  fi
}
case $step in
  linux) build linux ;;
  wasm)
    build wasm || exit 1
    mkdir -p "$dist"; cp "$OUT/programs-wasm/pentobi/build/pentobi/pentobi" "$dist/app.wasm"
    ls -l "$dist/app.wasm" ;;
  data) bash "$(dirname "$0")/qt.sh" data quick && mkdir -p "$dist" && cp -a "${DIST_DIR:-$W/dist}/qt-quick/share" "$dist/" ;;
  *) exit 64 ;;
esac
