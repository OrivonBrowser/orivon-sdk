#!/bin/sh
# gtk3-own-protocol.sh <out.wasm>: ENV SDK (orivon-sdk.js), ORIVON_LINUX_CACHE with base, gl and gtk3. The copy of
# xdg-shell is made here from wayland-protocols, with the events newer than version 2 of xdg_toplevel taken out.
set -eu
out=$1
here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
env=$(ORIVON_BUILD=fork node "$SDK" linux env)
eval "$env"
xml=$(node "$SDK" linux pkg-config --variable=pkgdatadir wayland-protocols)/stable/xdg-shell/xdg-shell.xml
awk '/<event name="(configure_bounds|wm_capabilities)"/ { skip = 1 } skip && /<\/event>/ { skip = 0; next } !skip' "$xml" > "$work/old.xml"
wayland-scanner private-code "$work/old.xml" "$work/old.c"
orivon-cc -O2 "$here/gtk3-own-protocol.c" "$work/old.c" -o "$out" $(node "$SDK" linux pkg-config --cflags --libs gtk+-3.0)
