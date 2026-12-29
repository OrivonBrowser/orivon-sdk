#!/bin/bash
# OpenSSL 3.5 (Apache-2.0), static, kind fork: what GLib's TLS (glib-networking.sh) stands on. The same release as openssl.sh,
# which builds the C++ kind. Its folder of certificates is /etc/ssl, where the program host puts the system's.
NAME=openssl-fork V=3.5.2 URL=https://github.com/openssl/openssl/releases/download/openssl-3.5.2/openssl-3.5.2.tar.gz
SUM=c53a47e5e441c930c3928cf7bf6fb00e5d129b630e0aa873b08258656e7345ec
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
# The judge uses the system's OpenSSL.
linux () { built linux; }
wasm () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "unset CPPFLAGS LDFLAGS; ./Configure linux-generic32 no-shared no-docs no-asm no-pic no-tests no-afalgeng no-engine no-dso --prefix=/usr --libdir=lib --openssldir=/etc/ssl > configure.log 2>&1 && make -j$JOBS build_sw > make.log 2>&1 && make DESTDIR='$dir/stage' install_sw > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
