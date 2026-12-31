#!/bin/sh
# suite.sh <folder of demos.sh> [test names]: GTK's own testsuite/gtk and testsuite/gdk programs, built with the released
# kit and set: <folder>/suite/out/<name>.wasm. A test that cannot be built is said.
set -eu
out=$(cd "$1" && pwd); shift; here=$(cd "$(dirname "$0")" && pwd); SDK=${SDK:-$here/../../../../../sdk/bin/orivon-sdk.js}
s=$out/suite; mkdir -p "$s/proj" "$s/out"
cp "$here/suite.meson" "$s/proj/meson.build"; rm -rf "$s/proj/testsuite" "$s/proj/gtk"
cp -r "$out/src/testsuite" "$s/proj/testsuite"; mkdir -p "$s/proj/gtk"
cp "$out/src/gtk/gtkallocatedbitmask.c" "$out/src/gtk/gtkrbtree.c" "$out/src/gtk/gtkkeyhash.c" "$out/src/gtk/gtkprivate.c" "$out/src/gtk"/*.h "$out/src/gtk"/gtk-builder-tool*.c "$out/src/gtk/gtk-query-settings.c" "$s/proj/gtk/"
# notify.c names it by its place in GTK's sources.
mkdir -p "$s/proj/gdk/wayland"; cp "$out/src/gdk/wayland/gdkwayland.h" "$s/proj/gdk/wayland/"
cp "$out/src/proj/config.h" "$s/proj/config.h"
eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; export PKG_CONFIG="orivon-pkg-config --static"
[ -f "$s/build/build.ninja" ] || meson setup "$s/build" "$s/proj" --cross-file "$ORIVON_KIT/share/orivon.meson" -Ddefault_library=static -Dprefer_static=true --buildtype=release
names=$*; [ -n "$names" ] || names="$(sed -n "s/^ *'\([a-z0-9-]*\)',\$/\1/p" "$s/proj/meson.build") gtk-builder-tool gtk-query-settings autotestkeywords"
for n in $names; do
  if ninja -C "$s/build" -j2 "$n" > "$s/$n.log" 2>&1; then cp "$s/build/$n" "$s/out/$n.wasm"; echo "built $n"; else echo "not built $n: $(grep -m1 -E 'error|undefined' "$s/$n.log")"; fi
done
