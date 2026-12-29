#!/bin/bash
# MPFR 4.2.1, with its own tests.
NAME=mpfr V=4.2.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/m/mpfr4/mpfr4_4.2.1.orig.tar.xz FILE=mpfr4_4.2.1.orig.tar.xz
SUM=277807353a6726978996945af13e52829e3abd7a9a5b7fb2793894e18f1fcbb2
. "$(dirname "$0")/common.sh"
OPTS="--with-gmp=$DEPS"
fetch_step () { source_tree "$(tree_of)"; }
linux () { auto_linux_build $OPTS; }
wasm () { need wasm gmp && auto_wasm_build $OPTS; }
test_linux () { local dir; dir=$(ldir); run_linux "make -k -j$JOBS check > test.log 2>&1"; grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; }
test_host () {
  local dir; dir=$(wdir); host_env "$dir"; wasm_env_file
  in_wasm "$dir" "HOSTRUN_ROOT='$dir' SHIM='$SHIM' $MAKE_WASM -k check LOG_COMPILER='$HERE/hostrun' > test.log 2>&1"
  grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; grep -E '^FAIL' "$dir/test.log" | head -20
}
run_recipe "$@"
