#!/bin/bash
# libcurl 8.11.1 without TLS, which appstream-glib names (GIMP fetches nothing with it). curl licence.
NAME=curl V=8.11.1 URL=https://codeload.github.com/curl/curl/tar.gz/refs/tags/curl-8_11_1 FILE=curl-8.11.1.tar.gz
SUM=78baef817c33a0a11b990d031a706dc1486f614b581e22949fc101add32c4cc8
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-DBUILD_SHARED_LIBS=OFF -DBUILD_CURL_EXE=OFF -DBUILD_TESTING=OFF -DCURL_ENABLE_SSL=OFF -DCURL_DISABLE_LDAP=ON -DCURL_USE_LIBPSL=OFF -DCURL_USE_LIBSSH2=OFF -DUSE_LIBIDN2=OFF -DCURL_BROTLI=OFF -DCURL_ZSTD=OFF -DENABLE_THREADED_RESOLVER=ON"
linux () { built linux; }
wasm () { need wasm zlib && cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
