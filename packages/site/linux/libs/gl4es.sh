#!/bin/bash
# libGL: OpenGL 2.1 by gl4es 1.1.6 (MIT) over the OpenGL ES libraries of gpu/gl/, with their EGL. After wayland.sh.
NAME=gl4es V=1.1.6 URL=https://codeload.github.com/ptitSeb/gl4es/tar.gz/refs/tags/v1.1.6 FILE=gl4es-1.1.6.tar.gz
SUM=dca1d897e492a0cb163a3390f273fbd4cc7ab2367d236d93dc2b321ce108ed5c
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; host_env "$dir"; own "$dir"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; cmake -G Ninja -S src -B build -DCMAKE_TOOLCHAIN_FILE=$ROOT/libc/orivon/programs/serve/wasix.cmake -DCMAKE_BUILD_TYPE=Release -DNOX11=ON -DNOEGL=ON -DSTATICLIB=ON -DNO_LOADER=ON -DNO_INIT_CONSTRUCTOR=ON -DNO_GBM=ON -DDEFAULT_ES=2 > configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=no ninja -C build -j$JOBS > make.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  ORIVON_DESKTOP=$dir/build ORIVON_GL4ES=$(tree_of) bash "$LIBS/../gpu/gl/build.sh" "$KIND" "$DEPS" || return 1
  # The name CMake and GLVND-era build files ask for.
  ln -sf libGL.a "$DEPS/lib/libOpenGL.a" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
