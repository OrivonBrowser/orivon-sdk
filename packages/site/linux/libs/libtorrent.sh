#!/bin/bash
# libtorrent-rasterbar 2.0.10 (BSD-3-Clause), static, kind eh, with the headers of Boost 1.83 (BSL-1.0), which it and the
# programs on it include and of which nothing is compiled. Needs openssl.sh. libtorrent.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
V=2.0.10 SUM=cdd8d86dcddef604c1d563bcc6f34e2188cdd7adc45f927f8c3e9e98c364e120
BOOST_V=1.83.0 BOOST_SUM=404df4b4072fc7f2d4483d4fc2d61ff6f554dd80c9a812652684d5952e881c91
UB=http://archive.ubuntu.com/ubuntu/pool
# Ubuntu's archive holds Boost's modules apart, each with its include folder: they are laid over each other.
boost_headers () {
  local tmp=$OUT/boost-unpack; rm -rf "$tmp"; mkdir -p "$tmp" "$DEPS/eh/include"
  tar xf "$1" -C "$tmp" --wildcards '*/include/boost/*'
  find "$tmp" -type d -path '*/include/boost' -prune -exec cp -a {} "$DEPS/eh/include/" \;
  rm -rf "$tmp"; own "$DEPS/eh/include"
}
fetch_source () {
  local boost=$OUT/dl/boost-$BOOST_V.tar.xz lt=$OUT/dl/libtorrent-$V.tar.xz
  [ -f "$boost" ] || curl -sSfL --retry 3 --max-time 900 -o "$boost" "$UB/main/b/boost1.83/boost1.83_$BOOST_V.orig.tar.xz"
  [ -f "$lt" ] || curl -sSfL --retry 3 --max-time 900 -o "$lt" "$UB/universe/libt/libtorrent-rasterbar/libtorrent-rasterbar_$V.orig.tar.xz"
  echo "$BOOST_SUM  $boost" | sha256sum -c - > /dev/null; echo "$SUM  $lt" | sha256sum -c - > /dev/null
  [ -f "$OUT/src/libtorrent/.done" ] || { rm -rf "$OUT/src/libtorrent"; mkdir -p "$OUT/src/libtorrent"; tar xf "$lt" -C "$OUT/src/libtorrent" --strip-components=1; touch "$OUT/src/libtorrent/.done"; chmod -R a+rX "$OUT/src/libtorrent"; }
  [ -d "$DEPS/eh/include/boost" ] || boost_headers "$boost"
}
# The system's own (libtorrent-rasterbar-dev, the same release) serves the reference build.
linux () { :; }
wasm () { fetch_source; cross libtorrent "-DCMAKE_CXX_STANDARD=17 -DBOOST_ROOT='$DEPS/eh' -DBoost_NO_BOOST_CMAKE=ON -DBoost_INCLUDE_DIR='$DEPS/eh/include' -DOPENSSL_ROOT_DIR='$DEPS/eh' -DOPENSSL_INCLUDE_DIR='$DEPS/eh/include' -DOPENSSL_CRYPTO_LIBRARY='$DEPS/eh/lib/libcrypto.a' -DOPENSSL_SSL_LIBRARY='$DEPS/eh/lib/libssl.a'"; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
