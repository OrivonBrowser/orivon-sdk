#!/bin/sh
# alone.sh <out> [linux]: each library named alone, as a Makefile written for Linux does (with -lX11, and -lXt where the
# library is a set of widgets), links a program that takes the address of every function the Linux library exports.
# `linux` links the same with this computer's compiler: what fails there too is not ours.
set -u
export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1
CC=cc; [ "${2:-}" = linux ] || { eval "$(node "$sdk" linux env)"; CC=orivon-cc; }
libs=/usr/lib/x86_64-linux-gnu
for lib in Xau Xdmcp xcb xcb-composite xcb-cursor xcb-damage xcb-dpms xcb-dri2 xcb-dri3 xcb-ewmh xcb-glx xcb-icccm xcb-image \
  xcb-keysyms xcb-present xcb-randr xcb-record xcb-render xcb-render-util xcb-res xcb-screensaver xcb-shape xcb-shm xcb-sync \
  xcb-util xcb-xf86dri xcb-xfixes xcb-xinerama xcb-xinput xcb-xkb xcb-xtest xcb-xv xcb-xvmc X11 X11-xcb Xext Xrender Xfixes \
  Xdamage Xcomposite Xrandr Xi Xcursor Xinerama Xft ICE SM Xt Xmu Xmuu Xpm Xaw xkbfile Xtst ncursesw formw menuw panelw Xm; do
  so=$(ls $libs/lib$lib.so.* 2> /dev/null | head -1)
  [ -n "$so" ] || { echo "not ok alone-$lib no Linux library to judge by"; continue; }
  nm -D --defined-only "$so" | awk '$2=="T"||$2=="W"{print $3}' | sed 's/@.*//' | grep -vE '^_|^main$|\.' | sort -u > "$lib.syms"
  { awk '{print "extern void " $1 "(void);"}' "$lib.syms"; echo 'void (*volatile all[])(void) = {'; sed 's/$/,/' "$lib.syms"
    echo '0};'; echo 'int main(void) { return all[0] == 0; }'; } > "$lib.c"
  case $lib in Xaw|Xm|Xmu) more="-lXt -lX11" ;; xcb-*) more=-lxcb ;; xcb|Xau|Xdmcp|ncursesw) more= ;; formw|menuw|panelw) more=-lncursesw ;; *) more=-lX11 ;; esac
  # shellcheck disable=SC2086
  if $CC -w -fno-builtin "$lib.c" -l$lib $more -o "$lib.out" > "$lib.log" 2>&1; then echo "ok alone-$lib ($(wc -l < "$lib.syms") functions)"
  else echo "not ok alone-$lib $(grep -E 'undefined|error|cannot' "$lib.log" | sed 's/.*undefined symbol/undefined/' | sort -u | head -4 | tr '\n' ' ' | cut -c1-200)"; fi
done
