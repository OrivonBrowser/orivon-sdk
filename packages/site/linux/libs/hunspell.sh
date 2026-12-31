#!/bin/bash
# Hunspell 1.7.2 (LGPL-2.1 or MPL-1.1): spell checking, a static library. No tests are run.
NAME=hunspell V=1.7.2 URL=https://codeload.github.com/hunspell/hunspell/tar.gz/refs/tags/v1.7.2 FILE=hunspell-1.7.2.tar.gz
SUM=69fa312d3586c988789266eaf7ffc9861d9f6396c31fc930a014d551b59bbd6e
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
# The system's own serves the reference build.
linux () { built linux; }
wasm () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; own "$dir"
  in_wasm "$dir" "cd src/src/hunspell && sed 's/@HAVE_VISIBILITY@/0/' hunvisapi.h.in > hunvisapi.h && for f in *.cxx; do wasix++ -O2 -w -DHUNSPELL_STATIC -DBUILDING_LIBHUNSPELL -I. -c \$f -o \${f%.cxx}.o || exit 1; done && llvm-ar rcs '$dir/libhunspell-1.7.a' *.o > '$dir/make.log' 2>&1" || { first_errors "$dir/make.log"; return 1; }
  local inc=$DEPS/include/hunspell src=$dir/src/src/hunspell unwind=
  [ "$KIND" != eh ] || unwind=' -lunwind'
  mkdir -p "$inc" "$DEPS/lib/pkgconfig"
  cp "$src/hunvisapi.h" "$src/hunspell.hxx" "$src/hunspell.h" "$src/atypes.hxx" "$src/w_char.hxx" "$inc/"
  cp "$dir/libhunspell-1.7.a" "$DEPS/lib/"
  printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: hunspell\nDescription: Hunspell\nVersion: %s\nLibs: -L${libdir} -lhunspell-1.7 -lc++ -lc++abi%s\nCflags: -I${includedir}/hunspell -DHUNSPELL_STATIC\n' "$V" "$unwind" > "$DEPS/lib/pkgconfig/hunspell.pc"
  built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
