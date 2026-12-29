#!/bin/bash
# libglut: freeglut 3.8.0 (MIT) with its Wayland windows, drawing desktop OpenGL by libGL. After gl4es.sh.
NAME=freeglut V=3.8.0 URL=https://codeload.github.com/freeglut/freeglut/tar.gz/refs/tags/v3.8.0 FILE=freeglut-3.8.0.tar.gz
SUM=bc3d5ab1439769f53ce648657227d6f2f6de84d429cb1dbe0e98e0a2e61c4c49
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () {
  local dir xdg=$DEPS/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"
  wayland-scanner client-header "$xdg" "$dir/src/src/wayland/xdg-shell-client-protocol.h" && wayland-scanner private-code "$xdg" "$dir/src/src/wayland/xdg-shell-protocol.c" || return 1
  # A program may hold the same protocol's table, made by its own build.
  sed -i 's/^WL_PRIVATE const struct wl_interface/__attribute__((weak)) &/' "$dir/src/src/wayland/xdg-shell-protocol.c"
  own "$dir"
  in_wasm "$dir" "cmake -G Ninja -S src -B build -DCMAKE_TOOLCHAIN_FILE=$ROOT/libc/orivon/programs/serve/wasix.cmake -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX='$DEPS' -DCMAKE_INSTALL_LIBDIR=lib -DCMAKE_PREFIX_PATH='$DEPS' -DCMAKE_FIND_ROOT_PATH='$DEPS' \
    -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=BOTH -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=BOTH -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=BOTH \
    -DOPENGL_INCLUDE_DIR='$DEPS/include' -DOPENGL_gl_LIBRARY='$DEPS/lib/libGL.a' -DOPENGL_opengl_LIBRARY='$DEPS/lib/libGL.a' -DOPENGL_egl_LIBRARY='$DEPS/lib/libGL.a' \
    -DFREEGLUT_WAYLAND=ON -DFREEGLUT_GLES=OFF -DFREEGLUT_BUILD_SHARED_LIBS=OFF -DFREEGLUT_BUILD_STATIC_LIBS=ON -DFREEGLUT_BUILD_DEMOS=OFF > configure.log 2>&1 &&
    WASIXCC_RUN_WASM_OPT=no ninja -C build -j$JOBS > make.log 2>&1 && ninja -C build install > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  # A program links -lglut -lGL alone, as on Linux, where the shared library brings the rest.
  local lib=$DEPS/lib/libglut.a parts one; parts=$(mktemp -d)
  for one in wayland-client wayland-cursor wayland-egl xkbcommon; do
    (mkdir "$parts/$one" && cd "$parts/$one" && llvm-ar x "$DEPS/lib/lib$one.a") || return 1
  done
  find "$parts" -type f | sort | xargs llvm-ar qs "$lib" || return 1
  rm -rf "$parts"
  printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: glut\nDescription: freeglut, over the display of orivon-sdk\nVersion: %s\nRequires: gl\nLibs: -L${libdir} -lglut -lm\nCflags: -I${includedir}\n' "$V" > "$DEPS/lib/pkgconfig/glut.pc"
  built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
