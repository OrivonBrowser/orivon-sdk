#!/bin/bash
# appstream-glib 0.8.3, which GIMP reads the description of an extension with. LGPL-2.1-or-later.
NAME=appstream-glib V=0.8.3 URL=https://codeload.github.com/hughsie/appstream-glib/tar.gz/refs/tags/appstream_glib_0_8_3 FILE=appstream-glib-0.8.3.tar.gz
SUM=15ad7690b0132d883bd066699a7b55f6cef4c0f266d18d781ce5d8112fb4ee63
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-Ddep11=false -Dbuilder=false -Drpm=false -Dalpm=false -Dfonts=false -Dman=false -Dintrospection=false"
linux () { built linux; }
# Its library is a shared one whatever is asked, which this build cannot link: the objects are archived by hand.
install_library () {
  local dir objects; dir=$(wdir)
  objects=$(ls "$dir"/build/libappstream-glib/libappstream-glib.so*.p/*.o) || return 1
  mkdir -p "$DEPS/include/libappstream-glib" "$DEPS/lib/pkgconfig"
  llvm-ar rcs "$DEPS/lib/libappstream-glib.a" $objects && cp "$dir"/src/libappstream-glib/*.h "$dir"/build/libappstream-glib/as-version.h "$DEPS/include/libappstream-glib/" &&
    sed -e 's|^prefix=.*|prefix=${pcfiledir}/../..|' -e 's|^Requires.private: .*|&, libcurl|' "$dir/build/meson-private/appstream-glib.pc" > "$DEPS/lib/pkgconfig/appstream-glib.pc" && built
}
wasm () { need wasm glib json-glib libarchive curl libuuid gdk-pixbuf && { meson_wasm_build $OPTS || install_library; }; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
