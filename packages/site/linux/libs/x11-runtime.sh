#!/bin/bash
# x11-runtime.sh [out]: what the runtime archive holds for a program that speaks X11, gathered from the fork build's prefix:
# the server, its starter and keymap compiler, the core fonts, the data Xlib and Xwayland read, and the keymaps compiled ahead
# (<deps>/keymaps/, which tests/xwm/keymaps.sh makes). Default out: <deps>/x11-runtime.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
deps=${ORIVON_DEPS:-$W/deps}/fork out=${1:-${ORIVON_DEPS:-$W/deps}/x11-runtime}
rm -rf "$out"; mkdir -p "$out/bin" "$out/share/X11" "$out/share/terminfo" "$out/xkm"
for program in Xwayland xsession xkbcomp; do cp "$deps/bin/$program" "$out/bin/"; done
node "$here/prepare-wasm.mjs" "$out"/bin/*
for data in xkb locale XErrorDB; do cp -rL "$deps/share/X11/$data" "$out/share/X11/"; done
# The widgets' defaults of programs built in the same prefix, such as xcalc's.
[ ! -d "$deps/share/X11/app-defaults" ] || cp -rL "$deps/share/X11/app-defaults" "$out/share/X11/"
# The bitmaps a resource names at run time (libXmu looks here: patches/libXmu).
[ ! -d "$deps/include/X11/bitmaps" ] || cp -rL "$deps/include/X11/bitmaps" "$out/share/X11/"
for name in x/xterm x/xterm-256color; do
  [ ! -f "$deps/share/terminfo/$name" ] || { mkdir -p "$out/share/terminfo/${name%/*}"; cp "$deps/share/terminfo/$name" "$out/share/terminfo/$name"; }
done
# The server's core fonts. A site fetches one only when a program opens it.
bash "$here/xfonts.sh" "$out/share/fonts/X11"
for keymap in "${ORIVON_DEPS:-$W/deps}"/keymaps/*.xkm; do [ ! -f "$keymap" ] || cp "$keymap" "$out/xkm/"; done
# Without them every start compiles the keymap anew, which the person waits for: a runtime is not made without them.
# ORIVON_KEYMAPS=none leaves them out on purpose, as tests/xwm/keymaps.sh does, which makes them from a runtime.
[ -n "$(ls "$out/xkm")" ] || [ "${ORIVON_KEYMAPS:-}" = none ] ||
  { echo "x11-runtime: no keymaps compiled ahead: run tests/xwm/keymaps.sh <deps>/fork <folder>, then this again (ORIVON_KEYMAPS=none leaves them out)" >&2; exit 1; }
du -sk "$out" | awk '{ print "x11-runtime: " $1 " KiB" }'
