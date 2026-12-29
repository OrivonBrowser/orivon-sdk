#!/bin/bash
# Graphene 1.10.8 with its GObject types. Its tests run on both.
NAME=graphene V=1.10.8 URL=https://codeload.github.com/ebassi/graphene/tar.gz/refs/tags/1.10.8 FILE=graphene-1.10.8.tar.gz
SUM=922dc109d2dc5dc56617a29bd716c79dd84db31721a8493a13a5f79109a4a4ed
. "$(dirname "$0")/common.sh"
OPTS="-Dgobject_types=true -Dintrospection=disabled -Dtests=true -Dsse2=false -Darm_neon=false"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dtests=false"
# Its tests are written with mutest, taken in as a subproject at a pinned commit.
fetch_step () {
  meson_fetch || return 1; [ -f "$(tree_of)/subprojects/mutest/meson.build" ] && return 0
  get https://codeload.github.com/ebassi/mutest/tar.gz/18a20071773f7c4b75e82a931ef9b916b273b3e5 f52f4945308509270e79b53d718a100fc0720d93d2520f2c583b7aadaeeaa01a mutest-18a2007.tar.gz &&
    mkdir -p "$(tree_of)/subprojects/mutest" && tar xf "$ARCHIVE" --strip-components=1 -C "$(tree_of)/subprojects/mutest"
}
linux () { need linux glib && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm glib && need linux glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
