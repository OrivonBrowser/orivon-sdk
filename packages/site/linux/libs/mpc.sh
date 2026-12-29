#!/bin/bash
# MPC 1.3.1, with its own tests.
NAME=mpc V=1.3.1 URL=http://archive.ubuntu.com/ubuntu/pool/main/m/mpclib3/mpclib3_1.3.1.orig.tar.gz FILE=mpclib3_1.3.1.orig.tar.gz
SUM=ab642492f5cf882b74aa0cb730cd410a81edcdbec895183ce930e706c1c759b8
. "$(dirname "$0")/common.sh"
OPTS="--with-gmp=$DEPS --with-mpfr=$DEPS"
fetch_step () { source_tree "$(tree_of)"; }
linux () { auto_linux_build $OPTS; }
wasm () { need wasm gmp mpfr && auto_wasm_build $OPTS; }
test_linux () { local dir; dir=$(ldir); run_linux "make -k -j$JOBS check > test.log 2>&1"; grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; }
test_host () {
  local dir; dir=$(wdir); host_env "$dir"; wasm_env_file
  in_wasm "$dir" "HOSTRUN_ROOT='$dir' SHIM='$SHIM' $MAKE_WASM -k check LOG_COMPILER='$HERE/hostrun' > test.log 2>&1"
  grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; grep -E '^FAIL' "$dir/test.log" | head -20
}
run_recipe "$@"
