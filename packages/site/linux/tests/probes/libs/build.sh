#!/bin/bash
# build.sh <out folder> <probe>...: each probe built for this computer (<out>/linux) and for a tab (<out>/tab, kind fork),
# with what it reads while running beside it in <out>/files.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd); shift
sdk=$here/../../../../../sdk/bin/orivon-sdk.js
mkdir -p "$out/linux" "$out/tab" "$out/files/probe/schemas" "$out/work"
cp "$here/progs/res/"*.gschema.xml "$out/files/probe/schemas/" && glib-compile-schemas "$out/files/probe/schemas"
glib-compile-resources --sourcedir="$here/progs/res" --target="$out/files/probe/probe.gresource" "$here/progs/res/probe.gresource.xml"
eval "$(ORIVON_BUILD=${ORIVON_BUILD:-fork} node "$sdk" linux env 2>/dev/null)"
for p in "$@"; do
	src=$here/progs/$p.c
	pkgs=$(sed -n 's/^\/\/ pkgs: *//p' "$src" | head -1); more=$(sed -n 's/^\/\/ libs: *//p' "$src" | head -1)
	gcc -O1 -o "$out/linux/$p" "$src" $(pkg-config --cflags --libs $pkgs) $more 2> "$out/work/$p.linux.log" || echo "$p: no Linux build (work/$p.linux.log)"
	orivon-cc -O1 -o "$out/tab/$p.wasm" "$src" $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs $pkgs) $more 2> "$out/work/$p.tab.log" || echo "$p: no tab build (work/$p.tab.log)"
done
