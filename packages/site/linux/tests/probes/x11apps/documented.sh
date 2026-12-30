#!/bin/sh
# documented.sh <out>: programs built the way a Makefile written for Linux names the libraries, with -l alone, and the
# way docs/site-linux-libraries.md lists them. One line a check. Needs ORIVON_LINUX_CACHE.
set -u
export ORIVON_BUILD=fork
# `documented.sh <out> linux` builds the same with this computer's own compiler and libraries, the judge.
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1
CC=cc; [ "${2:-}" = linux ] || { eval "$(node "$sdk" linux env)"; CC=orivon-cc; }
try () { # try <claim> <source> <libs...>
  id=$1 src=$2; shift 2
  if $CC "$here/$src" "$@" -o "$id.wasm" > "$id.log" 2>&1; then echo "ok $id"
  else echo "not ok $id $(grep -E 'undefined|error' "$id.log" | head -3 | tr '\n' ' ' | cut -c1-300)"; fi
}
try l-X11 d-x11.c -lX11
try l-xcb d-xcb.c -lxcb
try l-Xext d-x11.c -lXext -lX11
try l-Xt d-xt.c -lXt -lX11
try l-xcb-image d-xcbimage.c -lxcb-image -lxcb-shm -lxcb-util -lxcb
try l-Xaw d-xaw.c -lXaw -lXmu -lXt -lX11
try l-Xt-before-Xaw d-vendor.c -lXt -lXaw -lXmu -lX11
try l-Xt-before-Xm d-vendor-xm.c -lXt -lXm -lX11
try l-Xaw7 d-xaw.c -lXaw7 -lXmu -lXt -lX11
try l-Xm d-xm.c -lXm -lXt -lX11
try l-Xft d-xft.c -lXft -lX11 $(pkg-config --cflags freetype2)
try l-Xpm d-x11.c -lXpm -lX11
try l-ncurses d-nc.c -lncurses
try l-ncursesw d-nc.c -lncursesw
try l-curses d-nc.c -lcurses
try l-tinfo d-nc.c -lncurses -ltinfo
try l-ncurses-h d-nc2.c -lncursesw -ltinfow
try l-form d-form.c -lform -lmenu -lpanel -lncurses
