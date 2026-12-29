#!/bin/bash
# libxcvt 0.1.2: video mode timings, for Xwayland. Linux uses the system's.
NAME=libxcvt V=0.1.2 URL=http://archive.ubuntu.com/ubuntu/pool/main/libx/libxcvt/libxcvt_0.1.2.orig.tar.xz FILE=libxcvt-0.1.2.tar.xz
SUM=0561690544796e25cfbd71806ba1b0d797ffe464e9796411123e79450f71db38
. "$(dirname "$0")/common.sh"
linux () { built linux; }
# Its build makes a shared library whatever is asked, so its one source is compiled here.
wasm () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "wasixcc -O2 -Iinclude -c lib/libxcvt.c -o libxcvt.o && llvm-ar rcs libxcvt.a libxcvt.o" || return 1
  mkdir -p "$dir/stage/usr/lib/pkgconfig" "$dir/stage/usr/include/libxcvt"
  cp "$dir/libxcvt.a" "$dir/stage/usr/lib/"; cp "$dir"/include/libxcvt/*.h "$dir/stage/usr/include/libxcvt/"
  printf 'prefix=/usr\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\nName: libxcvt\nDescription: CVT mode timings\nVersion: %s\nLibs: -L${libdir} -lxcvt\nLibs.private: -lm\nCflags: -I${includedir}\n' "$V" > "$dir/stage/usr/lib/pkgconfig/libxcvt.pc"
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
