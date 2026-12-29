#!/bin/bash
# OpenSSL 3.5 (Apache-2.0), static, kind eh: Qt's TLS and libtorrent's. Its Configure has no name for this system, so it
# takes a 32-bit Linux's. openssl.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
V=3.5.2 SUM=c53a47e5e441c930c3928cf7bf6fb00e5d129b630e0aa873b08258656e7345ec
URL=https://github.com/openssl/openssl/releases/download/openssl-$V/openssl-$V.tar.gz
fetch_source () { fetch $URL $SUM openssl-$V.tar.gz; }
# The system's own serves the reference build.
linux () { :; }
wasm () {
  fetch_source; wasm_env_file
  local dir=$OUT/openssl-wasm; rm -rf "$dir"; mkdir -p "$dir"; cp -a "$OUT/src/openssl-$V/." "$dir/"; own "$dir"
  in_wasm "$dir" "export WASIXCC_WASM_EXCEPTIONS=yes; unset CPPFLAGS LDFLAGS; ./Configure linux-generic32 no-shared no-docs no-asm no-pic no-tests no-afalgeng no-engine no-dso -DHAVE_FORK=0 --prefix='$DEPS/eh' --libdir=lib --openssldir=/etc/ssl > configure.log 2>&1 && make -j$JOBS build_sw > make.log 2>&1" || { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  make -s -C "$dir" install_sw > "$dir/install.log" 2>&1; own "$DEPS/eh"
}
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
