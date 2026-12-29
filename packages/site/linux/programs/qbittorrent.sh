#!/bin/bash
# qbittorrent.sh fetch|linux|wasm: qBittorrent 5.1.2 (GPL-2.0-or-later) with its window, as its project released it,
# against the Qt of libs/ and libtorrent.sh. Needs qtbase, qtsvg, qtwayland, qttools (this computer), openssl and
# libtorrent. wasm writes $W/dist/qbittorrent/app.wasm; the Linux build is left in the build folder.
. "$(dirname "$0")/../libs/qt-common.sh"
V=5.1.2 SUM=a35448f3c8cb57d033bd3c4bd66c63417b0ca793ae7e9c5c5053960e2229ad9e
fetch_source () { fetch https://codeload.github.com/qbittorrent/qBittorrent/tar.gz/refs/tags/release-$V $SUM qbittorrent-$V.tar.gz; }
# A copy of its own: the configuration writes a header into the source.
tree () { rm -rf "$1"; mkdir -p "$1"; cp -a "$OUT/src/qBittorrent-release-$V" "$1/src"; own "$1"; }
ARGS="-G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER_LAUNCHER=ccache -DSTACKTRACE=OFF"
linux () {
  fetch_source; local dir=$OUT/qbittorrent-linux; tree "$dir"
  sandbox "$dir" sh -c "export CCACHE_DIR='$CCACHE_DIR'; '$QT_HOST/bin/qt-cmake' -S src -B build $ARGS -DCMAKE_CXX_STANDARD_LIBRARIES=-lwayland-egl > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
}
wasm () {
  fetch_source; local dir=$OUT/qbittorrent-wasm; tree "$dir"; cross_toolchain "$dir"; own "$dir"
  sandbox "$dir" sh -c "$(cross_env "$dir"); cmake -S src -B build $ARGS -DCMAKE_TOOLCHAIN_FILE='$dir/toolchain.cmake' -DQT_HOST_PATH='$QT_HOST' -DCMAKE_PREFIX_PATH='$DEPS/eh' -DBOOST_ROOT='$DEPS/eh' -DBoost_NO_BOOST_CMAKE=ON -DBoost_INCLUDE_DIR='$DEPS/eh/include' -DOPENSSL_ROOT_DIR='$DEPS/eh' -DOPENSSL_INCLUDE_DIR='$DEPS/eh/include' -DOPENSSL_CRYPTO_LIBRARY='$DEPS/eh/lib/libcrypto.a' -DOPENSSL_SSL_LIBRARY='$DEPS/eh/lib/libssl.a' -DZLIB_INCLUDE_DIR='$DEPS/eh/include' -DZLIB_LIBRARY='$DEPS/eh/lib/libz.a' > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  local dist=${DIST_DIR:-$W/dist}/qbittorrent; mkdir -p "$dist"; cp "$dir/build/qbittorrent" "$dist/app.wasm"
  ls -l "$dist/app.wasm"
}
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
