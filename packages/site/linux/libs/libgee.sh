#!/bin/bash
# libgee 0.20.6, the collections of Vala programs. LGPL-2.1-or-later. Built from its Vala sources with this machine's valac.
NAME=libgee V=0.20.6 URL=https://codeload.github.com/GNOME/libgee/tar.gz/refs/tags/0.20.6 FILE=libgee-0.20.6.tar.gz
SUM=3dbf84f1b9ed9087e645d918dcb3f1dd7ce8b4c4c53e8500e6082e6150e1628d
. "$(dirname "$0")/common.sh"
OPTS="--disable-introspection"
fetch_step () { source_tree "$(tree_of)" && { [ -f "$(tree_of)/configure" ] || { own "$(tree_of)"; bash "$ROOT/libc/test.sh" --run "$(tree_of)" sh -c 'autoreconf -fi > autoreconf.log 2>&1'; }; }; }
linux () { auto_linux_build $OPTS; }
wasm () { need wasm glib && auto_wasm_build $OPTS; }
test_linux () { local dir; dir=$(ldir); run_linux "make -j$JOBS check > test.log 2>&1"; grep -E '^# (TOTAL|PASS|FAIL)|^ok|^not ok' "$dir/test.log" | tail -20; }
test_host () {
  local dir; dir=$(wdir); host_env "$dir"; wasm_env_file
  in_wasm "$dir" "HOSTRUN_ROOT='$dir' SHIM='$SHIM' $MAKE_WASM -k check LOG_COMPILER='$HERE/hostrun' > test.log 2>&1"
  grep -E '^# (TOTAL|PASS|FAIL)|^not ok' "$dir/test.log"
}
run_recipe "$@"
