#!/bin/bash
# gsettings-desktop-schemas 46.0, with the schemas of /usr/share/glib-2.0/schemas compiled.
NAME=gsettings-desktop-schemas V=46.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/g/gsettings-desktop-schemas/gsettings-desktop-schemas_46.0.orig.tar.xz FILE=gsettings-desktop-schemas-46.0.tar.xz
SUM=493a46a1161b6388d57aa72f632a79ce96c42d5ffbd1d0b00f496ec5876f8575
. "$(dirname "$0")/common.sh"
linux () { need linux glib && meson_linux_build -Dintrospection=false; }
wasm () { need linux glib && meson_data_build -Dintrospection=false && "$LDEPS/bin/glib-compile-schemas" "$DEPS/share/glib-2.0/schemas"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
