#!/bin/bash
# GLU 9.0.2 (SGI Free Software License B 2.0) over libGL (gl4es.sh). It is C++: a C program that links it links -lc++ too,
# which its .pc file names (and, in the build with
# exceptions, -lunwind). Linux uses the system's.
NAME=glu V=9.0.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/libg/libglu/libglu_9.0.2.orig.tar.gz FILE=libglu_9.0.2.tar.gz
SUM=24effdfb952453cc00e275e1c82ca9787506aba0282145fff054498e60e19a65
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () {
  [ -f "$DEPS/lib/pkgconfig/gl.pc" ] || { echo "glu: needs libGL (gl4es.sh)" >&2; return 1; }
  meson_wasm_build -Dgl_provider=gl -Dcpp_std=c++14 || return 1
  # The NURBS code is C++ that throws: with exceptions its C++ runtime needs the unwinder as well.
  local unwind=; [ "$KIND" != eh ] || unwind=' -lunwind'
  grep -q -- '-lc++' "$DEPS/lib/pkgconfig/glu.pc" || sed -i "s/^Libs: .*/& -lc++ -lc++abi$unwind/" "$DEPS/lib/pkgconfig/glu.pc"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
