#!/bin/bash
# x11-merge.sh <prefix>: a shared X library brings what it stands on; a static one does not, and a Makefile says `-lXaw -lXt
# -lX11` and no more. Each of these is given the others' objects, which a linker takes only where a name is still missing.
set -eu
lib=${1:?prefix}/lib
merge () { # merge <library> <library to take in>...
  local into=$1 script; shift
  [ -f "$lib/lib$into.a" ] || return 0
  # Once a build of the library: one that is built again holds its own objects alone and is newer than the mark.
  local mark=$lib/../.built/merged-$into
  if [ -f "$mark" ] && [ ! "$lib/lib$into.a" -nt "$mark" ]; then return 0; fi
  script="create $lib/lib$into.new"
  script="$script"$'\n'"addlib $lib/lib$into.a"
  local other; for other; do script="$script"$'\n'"addlib $lib/lib$other.a"; done
  printf '%s\nsave\nend\n' "$script" | llvm-ar -M
  mv "$lib/lib$into.new" "$lib/lib$into.a"; mkdir -p "$lib/../.built"; : > "$mark"
}
# libxcb first: a program of raw xcb says `-lxcb` alone, and the extensions of xcb are given what they stand on besides it.
merge xcb Xau Xdmcp
merge X11 xcb
merge Xt SM ICE
merge Xaw7 Xmu Xext Xpm
# libXaw names its shared version as -lXaw; there is none here.
if [ -f "$lib/libXaw7.a" ]; then rm -f "$lib"/libXaw*.so*; ln -sf libXaw7.a "$lib/libXaw.a"; fi
# Motif draws text with Xft, which stands on fontconfig and FreeType.
merge Xm Xmu Xext Xft Xrender fontconfig freetype expat png16 jpeg z
# The others named alone, beside -lX11 (or -lxcb), as a Makefile for shared libraries does.
merge Xmu Xext
merge SM ICE
merge Xrandr Xrender Xext
merge Xi Xext
merge Xtst Xi
merge Xinerama Xext
merge Xcursor Xrender Xfixes
merge Xft Xrender fontconfig freetype expat png16 jpeg z
merge fontenc z
merge xcb-render-util xcb-render
merge xcb-image xcb-shm xcb-util
merge xcb-cursor xcb-image xcb-render-util
