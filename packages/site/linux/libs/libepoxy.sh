#!/bin/bash
# libepoxy 1.5.10 for EGL and OpenGL ES that are linked in (patches/libepoxy): no dlopen. Its own tests run on Linux with Mesa's
# libraries; here a program with a stand-in eglGetProcAddress proves the patched path. An EGL library's egl.pc in the prefix
# makes epoxy.pc require it.
NAME=libepoxy V=1.5.10 URL=http://archive.ubuntu.com/ubuntu/pool/main/libe/libepoxy/libepoxy_1.5.10.orig.tar.gz FILE=libepoxy-1.5.10.tar.gz
SUM=a7ced37f4102b745ac86d6a70a9da399cc139ff168ba6b8002b4d8d43c900c15
. "$(dirname "$0")/common.sh"
linux () { meson_linux_build -Dglx=no -Degl=yes -Dx11=false -Dtests=true; }
# The library has no Khronos headers of its own: those of gpu/gl, so that no computer's version of them is in the archive.
wasm () {
  mkdir -p "$DEPS/include/EGL" "$DEPS/include/KHR"; cp "$LIBS"/../gpu/gl/include/EGL/{egl,eglext,eglplatform}.h "$DEPS/include/EGL/"; cp "$LIBS/../gpu/gl/include/KHR/khrplatform.h" "$DEPS/include/KHR/"
  C_ARGS=-DEGL_NO_X11 meson_wasm_build -Dglx=no -Degl=yes -Dx11=false -Dtests=false
}
test_linux () { meson_tests linux; }
test_host () {
  local dir; dir=$(wdir)-test; fresh_dir "$dir"; cp "$LIBS/tests/epoxy-linked".{c,expected} "$dir/"; own "$dir"; wasm_env_file
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; wasixcc -O1 -I'$DEPS/include' epoxy-linked.c -L'$DEPS/lib' -lepoxy -o epoxy-linked && '$HERE/hostrun' ./epoxy-linked > host.out" &&
    diff "$dir/epoxy-linked.expected" "$dir/host.out" && echo "epoxy linked: PASS"
}
run_recipe "$@"
