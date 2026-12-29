#!/bin/bash
# GLib 2.82 with gobject and gio. Its own tests are run by the C library's recipe (programs/lang-glib/glib.sh).
NAME=glib V=2.82.5 URL=https://codeload.github.com/GNOME/glib/tar.gz/refs/tags/2.82.5 FILE=glib-2.82.5.tar.gz
SUM=88a95bf56d1e0dec9480081995ebe238e0e51cc6fff687c8724f36fe04d6627f
. "$(dirname "$0")/common.sh"
OPTS="-Dtests=false -Dnls=disabled -Dselinux=disabled -Dlibmount=disabled -Dman-pages=disabled -Ddocumentation=false -Dintrospection=disabled -Dglib_debug=disabled -Dxattr=false"
# The archive leaves out gvdb, which GLib takes in as a subproject, at the revision its wrap file names.
# A program's trash is its own folder. GLib hands a file to the trash portal wherever portals are asked for, and has
# nothing to fall back to; the page cannot move a program's file, so the portal is left to a real Flatpak sandbox.
own_trash () {
  sed -i 's|if (glib_should_use_portal ())|if (g_file_test ("/.flatpak-info", G_FILE_TEST_EXISTS))|' "$(tree_of)/gio/glocalfile.c" &&
    grep -q '"/.flatpak-info"' "$(tree_of)/gio/glocalfile.c"
}
fetch_step () {
  meson_fetch && own_trash || return 1; [ -f "$(tree_of)/subprojects/gvdb/meson.build" ] && return 0
  get https://codeload.github.com/GNOME/gvdb/tar.gz/0854af0fdb6d527a8d1999835ac2c5059976c210 08352e54e8216d9001820c627c62858585465b51dc557cc22f0f4770ed182ebd gvdb.tar.gz &&
    mkdir -p "$(tree_of)/subprojects/gvdb" && tar xf "$ARCHIVE" --strip-components=1 -C "$(tree_of)/subprojects/gvdb"
}
linux () { meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm zlib pcre2 && need linux glib && meson_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
