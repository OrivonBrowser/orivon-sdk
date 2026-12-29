#!/bin/bash
# libwayland 1.23.1: client, cursor and egl, and the server its tests use. Its own tests run on both.
NAME=wayland V=1.23.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/w/wayland/wayland_1.23.1.orig.tar.gz FILE=wayland-1.23.1.tar.gz
SUM=158ec49af498f2558c7fbf7e8b070d010d4e270cc6076003a18a6c813f87e244
. "$(dirname "$0")/common.sh"
# Its tests fork, which the eh build does not have.
OPTS="-Ddocumentation=false -Ddtd_validation=false -Dtests=$([ $KIND = eh ] && echo false || echo true)"
linux () { meson_linux_build -Ddocumentation=false -Ddtd_validation=false -Dtests=true -Ddefault_library=static; }
# The scanner is the one this machine built: the wasm build does not compile its own.
# libwayland stands on libffi, the C library's own. A shared libwayland brings it; a build file that names only
# libwayland, as many do, links the static one too, because it holds libffi's objects.
ffi_within () {
  local ffi=$BW_ROOT/build/sysroots/$([ $KIND = eh ] && echo sysroot-exnref-eh || echo sysroot)/lib/wasm32-wasi/libffi.a lib one
  for one in client server cursor; do
    lib=$DEPS/lib/libwayland-$one.a
    printf 'create %s.new\naddlib %s\naddlib %s\nsave\nend\n' "$lib" "$lib" "$ffi" | llvm-ar -M && mv "$lib.new" "$lib" || return 1
  done
}
wasm () { need wasm expat && need linux wayland && meson_wasm_build $OPTS -Dscanner=false && ffi_within; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
