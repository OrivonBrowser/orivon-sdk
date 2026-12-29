#!/bin/bash
# bzip2 1.0.8. bzip2 licence (BSD-like).
NAME=bzip2 V=1.0.8 URL=https://codeload.github.com/libarchive/bzip2/tar.gz/refs/tags/bzip2-1.0.8 FILE=bzip2-1.0.8.tar.gz
SUM=db106b740252669664fd8f3a1c69fe7f689d5cd4b132f82ba82b9afba27627df
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
wasm () { local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "\$CC -O2 -c blocksort.c huffman.c crctable.c randtable.c compress.c decompress.c bzlib.c && \$AR rcs libbz2.a *.o" > "$dir/make.log" 2>&1 || { first_errors "$dir/make.log"; return 1; }
  mkdir -p "$DEPS/include" "$DEPS/lib/pkgconfig"; cp "$dir/bzlib.h" "$DEPS/include/"; cp "$dir/libbz2.a" "$DEPS/lib/"
  printf "prefix=\${pcfiledir}/../..\nlibdir=\${prefix}/lib\nincludedir=\${prefix}/include\nName: bzip2\nDescription: bzip2\nVersion: 1.0.8\nLibs: -L\${libdir} -lbz2\nCflags: -I\${includedir}\n" > "$DEPS/lib/pkgconfig/bzip2.pc"; built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
