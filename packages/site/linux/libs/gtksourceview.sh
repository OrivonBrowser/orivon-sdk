#!/bin/bash
# GtkSourceView 4.8.4, for GTK 3 programs, and its own tests. GtkSourceView for GTK 4 is gtksourceview5.sh.
NAME=gtksourceview V=4.8.4 URL=http://archive.ubuntu.com/ubuntu/pool/universe/g/gtksourceview4/gtksourceview4_4.8.4.orig.tar.xz FILE=gtksourceview-4.8.4.tar.xz
SUM=7ec9d18fb283d1f84a3a3eff3b7a72b09a10c9c006597b3fbabbb5958420a87d
. "$(dirname "$0")/common.sh"
OPTS="-Dgir=false -Dvapi=false -Dgtk_doc=false -Dinstall_tests=false -Dglade_catalog=false"
# Their test programs are added by the project whatever its options say: without tests, their folders are left out.
drop_tests () { [ "$ORIVON_TESTS" = yes ] && [ -z "${ORIVON_NO_TESTS:-}" ] || sed -i -E "/^subdir\('(tests|testsuite)'\)$/d" "$(tree_of)/meson.build"; }
linux () { drop_tests; meson_linux_build $OPTS; }
# The library is declared shared, which a program built for fork() cannot link: its objects and the core archive are
# joined into a static one, and the rest is installed with a stand-in in place of the shared file.
install_static () {
  local dir lib=gtksourceview/libgtksourceview-4.so.0.0.0; dir=$(wdir)
  [ -f "$dir/build/gtksourceview/libgtksourceview-4core.a" ] || return 1
  : > "$dir/build/$lib"; ln -sf libgtksourceview-4.so.0.0.0 "$dir/build/gtksourceview/libgtksourceview-4.so.0"
  ln -sf libgtksourceview-4.so.0 "$dir/build/gtksourceview/libgtksourceview-4.so"; own "$dir/build"
  in_wasm "$dir" "meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" || return 1
  rm -f "$dir"/stage/usr/lib/libgtksourceview-4.so*
  # meson's internal archive is a thin one: the objects it names are taken from where they were built.
  llvm-ar rcs "$dir/stage/usr/lib/libgtksourceview-4.a" $(find "$dir"/build/gtksourceview/libgtksourceview-4core.a.p "$dir"/build/gtksourceview/libgtksourceview-4.so.0.0.0.p -name '*.o') && install_stage "$dir/stage" && sed -i "s/^Requires: /Requires: libxml-2.0, /" "$DEPS/lib/pkgconfig/gtksourceview-4.pc" && built
}
wasm () { drop_tests; need wasm gtk3 libxml2 && { meson_wasm_build $OPTS || install_static; }; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
