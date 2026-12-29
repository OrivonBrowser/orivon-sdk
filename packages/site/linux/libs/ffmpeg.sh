#!/bin/bash
# FFmpeg 7.1.1, the libraries (and, on Linux, the programs that make test files). LGPL-2.1-or-later: built with no GPL or nonfree
# part. SIMD is the compiler's: no assembly for this platform.
NAME=ffmpeg V=7.1.1 URL=https://codeload.github.com/FFmpeg/FFmpeg/tar.gz/refs/tags/n7.1.1 FILE=ffmpeg-7.1.1.tar.gz
SUM=f117507dc501f2a6c11f9241d8d0c3213846cfad91764361af37befd6b6c523d
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="--disable-doc --disable-autodetect --enable-zlib --disable-debug"
# configure is FFmpeg's own, not autoconf: the shared build helpers do not fit it.
linux () {
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  run_linux "./configure $OPTS --disable-x86asm --prefix='$LDEPS' > configure.log 2>&1 && make -j$JOBS > make.log 2>&1 && make install > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  built linux
}
wasm () {
  need wasm zlib || return 1
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "./configure $OPTS --enable-cross-compile --arch=wasm32 --target-os=linux --cc=wasixcc --cxx=wasix++ --ar=llvm-ar --ranlib=llvm-ranlib --nm=llvm-nm --host-cc=cc --pkg-config=pkg-config --pkg-config-flags=--static --disable-programs --disable-stripping --extra-cflags='-msimd128 -O3' --prefix=/usr > configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=$([ $KIND = fork ] && echo yes || echo no) make -j$JOBS > make.log 2>&1 && make install DESTDIR='$dir/stage' > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
