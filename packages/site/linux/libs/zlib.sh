#!/bin/bash
# zlib 1.3.1. Its tests are run by the C library's own recipes; Linux uses the system's.
NAME=zlib V=1.3.1 URL=https://github.com/madler/zlib/releases/download/v1.3.1/zlib-1.3.1.tar.gz FILE=zlib-1.3.1.tar.gz
SUM=9a93b2b7dfdac77ceba5a558a580e74667dd6fede4585b91eefb60f03b72df23
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "CHOST=wasm32 ./configure --static --prefix=/usr > configure.log 2>&1 && make -j$JOBS libz.a > make.log 2>&1 && make install DESTDIR='$dir/stage' > install.log 2>&1" &&
    install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
