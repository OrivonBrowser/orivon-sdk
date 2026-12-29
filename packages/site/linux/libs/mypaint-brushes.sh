#!/bin/bash
# The brushes GIMP paints with (data). CC0-1.0.
NAME=mypaint-brushes V=1.3.1 URL=https://codeload.github.com/mypaint/mypaint-brushes/tar.gz/refs/tags/v1.3.1 FILE=mypaint-brushes-1.3.1.tar.gz
SUM=e6d0f51adb2ad507c12aa40a78265638cb21c53f4eb761c274d044677afaa1ff
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)" && { [ -x "$(tree_of)/configure" ] || (cd "$(tree_of)" && ./autogen.sh > autogen.log 2>&1); }; }
linux () { auto_linux_build; }
wasm () { local dir; dir=$(wdir); fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  TEST_ENV="PATH=/usr/local/bin:/usr/bin:/bin" bash "$ROOT/libc/test.sh" --run "$dir" sh -c "./configure --prefix=/usr > configure.log 2>&1 && make install DESTDIR='$dir/stage' > install.log 2>&1" && install_stage "$dir/stage" && built; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
