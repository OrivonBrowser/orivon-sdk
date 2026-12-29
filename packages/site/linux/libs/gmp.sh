#!/bin/bash
# GMP 6.3.0, for MPFR and MPC. Its tests are also run by the C library's recipe (programs/lang-glib/gmp.sh).
NAME=gmp V=6.3.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/g/gmp/gmp_6.3.0+dfsg.orig.tar.xz FILE=gmp_6.3.0+dfsg.orig.tar.xz
SUM=bd2966e6d277f79328e894a5a9f3ba3fbf2ed2be81def5f48623e30c23fb1572
. "$(dirname "$0")/common.sh"
OPTS="--disable-assembly"
fetch_step () { source_tree "$(tree_of)"; }
# The tarball leaves the manual out, and configure still wants its makefile.
fetch_step () { source_tree "$(tree_of)" && mkdir -p "$(tree_of)/doc" && printf 'all check install distclean clean:\n' > "$(tree_of)/doc/Makefile.in"; }
linux () { auto_linux_build $OPTS; }
wasm () { auto_wasm_build $OPTS; }
test_linux () { local dir; dir=$(ldir); run_linux "make -k -j$JOBS check > test.log 2>&1"; grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; }
test_host () {
  local dir; dir=$(wdir); host_env "$dir"; wasm_env_file
  in_wasm "$dir" "HOSTRUN_ROOT='$dir' SHIM='$SHIM' $MAKE_WASM -k check LOG_COMPILER='$HERE/hostrun' > test.log 2>&1"
  grep -E '^# (TOTAL|PASS|FAIL|XFAIL|ERROR|SKIP)' "$dir/test.log"; grep -E '^FAIL' "$dir/test.log" | head -20
}
run_recipe "$@"
