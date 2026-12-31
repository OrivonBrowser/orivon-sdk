#!/bin/bash
# libdecor 0.2.2 (MIT): window frames for Wayland programs, a static library with its built-in fallback alone, which draws
# none: the frame is the display's where it offers one. No plugin is loaded, and libdecor says so on stderr at a start.
NAME=libdecor V=0.2.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/libd/libdecor-0/libdecor-0_0.2.2.orig.tar.gz FILE=libdecor-0.2.2.tar.gz
SUM=40a1d8be07d8b1f66e8fb98a1f4a84549ca6bf992407198a5055952be80a8525
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () {
  need wasm wayland wayland-protocols || return 1
  local dir protocols=$DEPS/share/wayland-protocols one; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"
  for one in stable/xdg-shell/xdg-shell unstable/xdg-decoration/xdg-decoration-unstable-v1; do
    local to=$dir/src/src/${one##*/}
    case $one in *decoration*) to=$dir/src/src/xdg-decoration ;; esac
    wayland-scanner client-header "$protocols/$one.xml" "$to-client-protocol.h" && wayland-scanner private-code "$protocols/$one.xml" "$to-protocol.c" || return 1
    # A program may hold the same protocol's table, made by its own build.
    sed -i 's/^WL_PRIVATE const struct wl_interface/__attribute__((weak)) &/' "$to-protocol.c"
  done
  printf '#define VERSION "%s"\n#define LIBDECOR_PLUGIN_DIR "/usr/lib/libdecor/plugins-1"\n#define LIBDECOR_PLUGIN_API_VERSION 1\n#define HAVE_MKOSTEMP 1\n#define HAVE_XDG_SHELL_V6 1\n' "$V" > "$dir/src/config.h"
  own "$dir"
  in_wasm "$dir" "cd src && for f in libdecor libdecor-fallback cursor-settings xdg-shell-protocol xdg-decoration-protocol; do wasixcc -O2 -w -D_GNU_SOURCE -I. -Isrc \$(pkg-config --cflags wayland-client) -c src/\$f.c -o '$dir'/\$f.o || exit 1; done && llvm-ar rcs '$dir/libdecor-0.a' '$dir'/*.o > '$dir/make.log' 2>&1" || { first_errors "$dir/make.log"; return 1; }
  mkdir -p "$DEPS/include/libdecor-0" "$DEPS/lib/pkgconfig"
  cp "$dir/src/src/libdecor.h" "$DEPS/include/libdecor-0/"
  cp "$dir/libdecor-0.a" "$DEPS/lib/"
  printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: libdecor-0\nDescription: window frames for Wayland programs\nVersion: %s\nRequires.private: wayland-client\nLibs: -L${libdir} -ldecor-0\nCflags: -I${includedir}/libdecor-0\n' "$V" > "$DEPS/lib/pkgconfig/libdecor-0.pc"
  built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
