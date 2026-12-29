#!/bin/sh
# demos.sh <folder>: gtk3-demo and gtk3-widget-factory of GTK 3.24.43, built from unmodified source with the released
# kit and the gtk3 set, as a developer would: <folder>/out/{gtk3-demo,gtk3-widget-factory}.wasm. SDK is bin/orivon-sdk.js.
set -eu
out=$(mkdir -p "$1" && cd "$1" && pwd); here=$(cd "$(dirname "$0")" && pwd); SDK=${SDK:-$here/../../../../../sdk/bin/orivon-sdk.js}
[ -f "$out/gtk.tar.gz" ] || curl -sSfL --retry 3 -o "$out/gtk.tar.gz" https://codeload.github.com/GNOME/gtk/tar.gz/refs/tags/3.24.43
echo "ab197f76719fc875067671247533f8e5bd2bc090568ec17317de410d06397b7f  $out/gtk.tar.gz" | sha256sum -c --status
[ -d "$out/src" ] || { mkdir "$out/src"; tar xf "$out/gtk.tar.gz" --strip-components=1 -C "$out/src"; }
mkdir -p "$out/src/proj" "$out/out"; cp "$here/demos.meson" "$out/src/proj/meson.build"
rm -rf "$out/src/proj/demo" "$out/src/proj/factory"
cp -r "$out/src/demos/gtk-demo" "$out/src/proj/demo"; cp -r "$out/src/demos/widget-factory" "$out/src/proj/factory"
{ echo '#define GTK_VERSION "3.24.43"'; echo '#define PACKAGE_VERSION "3.24.43"'; echo '#define GETTEXT_PACKAGE "gtk30"'; for h in RINT LOG2 EXP2 ROUND NEARBYINT TRUNC FMIN FMAX DECL_ISINF DECL_ISNAN ISINF ISNAN; do echo "#define HAVE_$h 1"; done; } > "$out/src/proj/config.h"
mkdir -p "$out/src/proj/gtk"; cp "$out/src/gtk/fallback-c89.c" "$out/src/proj/gtk/"
eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; export PKG_CONFIG="orivon-pkg-config --static"
[ -f "$out/build/build.ninja" ] || meson setup "$out/build" "$out/src/proj" --cross-file "$ORIVON_KIT/share/orivon.meson" -Ddefault_library=static -Dprefer_static=true --buildtype=release ${ORIVON_MESON_ARGS:-}
ninja -C "$out/build" -j2
cp "$out/build/gtk3-demo" "$out/out/gtk3-demo.wasm"; cp "$out/build/gtk3-widget-factory" "$out/out/gtk3-widget-factory.wasm"
