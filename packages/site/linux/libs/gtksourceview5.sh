#!/bin/bash
# GtkSourceView 5.14.2, for GTK 4 programs, and its own tests.
NAME=gtksourceview5 V=5.14.2 URL=https://codeload.github.com/GNOME/gtksourceview/tar.gz/refs/tags/5.14.2 FILE=gtksourceview-5.14.2.tar.gz
SUM=4b9afe0a72a75082de9e7d00a0e176696653ce23da0a5f2e9b9eafcfb4edfc00
. "$(dirname "$0")/common.sh"
OPTS="-Dintrospection=disabled -Dvapi=false -Ddocumentation=false -Dsysprof=false -Dinstall-tests=false -Dbuild-testsuite=true"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dbuild-testsuite=false"
# Their test programs are added by the project whatever its options say: without tests, their folders are left out.
drop_tests () { [ "$ORIVON_TESTS" = yes ] && [ -z "${ORIVON_NO_TESTS:-}" ] || sed -i -E "/^subdir\('(tests|testsuite)'\)$/d" "$(tree_of)/meson.build"; }
linux () { drop_tests; meson_linux_build $OPTS; }
# Its test programs are slow to link and some do not; the static library is complete without them and installs alone.
install_built () {
  local dir; dir=$(wdir)
  [ -f "$dir/build/gtksourceview/libgtksourceview-5.a" ] || return 1
  in_wasm "$dir" "meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" && install_stage "$dir/stage" && built
}
# Its resources register themselves from a constructor in a member no program names: the link is asked to take them.
wasm () {
  drop_tests
  need wasm gtk4 libxml2 pcre2 fontconfig && { meson_wasm_build $OPTS || install_built; } &&
    sed -i 's| -lgtksourceview-5| -Wl,-u,gtksourceview_get_resource -lgtksourceview-5|' "$DEPS/lib/pkgconfig/gtksourceview-5.pc"
}
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
