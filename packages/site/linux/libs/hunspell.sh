#!/bin/bash
# Hunspell 1.7.2 (LGPL-2.1 or MPL-1.1): spell checking, a static library. hunspell.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
V=1.7.2 SUM=69fa312d3586c988789266eaf7ffc9861d9f6396c31fc930a014d551b59bbd6e
fetch_source () { fetch https://codeload.github.com/hunspell/hunspell/tar.gz/refs/tags/v$V $SUM hunspell-$V.tar.gz; }
# The system's own serves the reference build.
linux () { :; }
wasm () {
  fetch_source; wasm_env_file
  local dir=$OUT/hunspell-wasm; rm -rf "$dir"; mkdir -p "$dir"; own "$dir"
  in_wasm "$dir" "export WASIXCC_WASM_EXCEPTIONS=yes; cd '$OUT/src/hunspell-$V/src/hunspell' && sed 's/@HAVE_VISIBILITY@/0/' hunvisapi.h.in > '$dir/hunvisapi.h' && for f in *.cxx; do wasix++ -O2 -w -DHUNSPELL_STATIC -DBUILDING_LIBHUNSPELL -I'$dir' -I. -c \$f -o '$dir'/\${f%.cxx}.o || exit 1; done && llvm-ar rcs '$dir/libhunspell-1.7.a' '$dir'/*.o" || return 1
  local inc=$DEPS/eh/include/hunspell src=$OUT/src/hunspell-$V/src/hunspell
  mkdir -p "$inc" "$DEPS/eh/lib/pkgconfig"
  cp "$dir/hunvisapi.h" "$src/hunspell.hxx" "$src/hunspell.h" "$src/atypes.hxx" "$src/w_char.hxx" "$inc/"
  cp "$dir/libhunspell-1.7.a" "$DEPS/eh/lib/"
  printf 'prefix=%s\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: hunspell\nDescription: Hunspell\nVersion: %s\nLibs: -L${libdir} -lhunspell-1.7\nCflags: -I${includedir}/hunspell -DHUNSPELL_STATIC\n' "$DEPS/eh" $V > "$DEPS/eh/lib/pkgconfig/hunspell.pc"
}
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
