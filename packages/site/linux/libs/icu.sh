#!/bin/bash
# ICU 76.1 (Unicode-3.0): characters, locales, collation and dates for C and C++ programs, static, with its data linked in.
# The build for a page takes the data tools of a build for this computer, which it makes first. Its own tests are not run.
NAME=icu V=76.1 URL=https://github.com/unicode-org/icu/releases/download/release-76-1/icu4c-76_1-src.tgz FILE=icu4c-76_1-src.tgz
SUM=dfacb46bfe4747410472ce3e1144bf28a102feeaa4e3875bac9b4c6cf30f4f3e
. "$(dirname "$0")/common.sh"
OPTS="--disable-shared --enable-static --disable-samples --disable-tests --disable-extras"
fetch_step () { source_tree "$(tree_of)"; }
linux () {
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; mkdir -p "$dir/build"; own "$dir"
  run_linux "cd build && ../src/source/configure $OPTS > ../configure.log 2>&1 && make -j$JOBS > ../make.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  built linux
}
wasm () {
  need linux icu || return 1
  local dir host; dir=$(wdir); host=$(ldir)/build; wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; mkdir -p "$dir/build"; own "$dir"
  # The linked-in data is a C file pkgdata compiles by itself, with the configured flags alone: they name ICU's own headers.
  in_wasm "$dir" "export CPPFLAGS=\"\$CPPFLAGS -I'$dir/src/source/common'\"; cd build && ../src/source/configure $CROSS $OPTS --with-cross-build='$host' --with-data-packaging=static --prefix=/usr --libdir=/usr/lib > ../configure.log 2>&1 && $MAKE_WASM PKGDATA_OPTS='--without-assembly -O \$(top_builddir)/data/icupkg.inc' > ../make.log 2>&1 && make install DESTDIR='$dir/stage' PKGDATA_OPTS='--without-assembly -O \$(top_builddir)/data/icupkg.inc' > ../install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  # ICU's C++ needs its runtime named for a link made by a C compiler.
  sed -i 's/^Libs: .*/& -lc++ -lc++abi/' "$dir/stage/usr/lib/pkgconfig/icu-uc.pc"
  [ "$KIND" != eh ] || sed -i 's/^Libs: .*/& -lunwind/' "$dir/stage/usr/lib/pkgconfig/icu-uc.pc"
  # Its build tools' files name the folders it was built in.
  rm -rf "$dir/stage/usr/lib/icu" "$dir/stage/usr/share/icu" "$dir/stage/usr/bin" "$dir/stage/usr/sbin"
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
