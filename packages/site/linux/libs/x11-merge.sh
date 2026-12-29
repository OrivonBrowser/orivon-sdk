#!/bin/bash
# x11-merge.sh <prefix>: a shared X library brings what it stands on; a static one does not, and a Makefile says `-lXaw -lXt
# -lX11` and no more. Each of these is given the others' objects, which a linker takes only where a name is still missing.
set -eu
lib=${1:?prefix}/lib
merge () { # merge <library> <library to take in>...
  local into=$1 script; shift
  [ -f "$lib/lib$into.a" ] || return 0
  [ ! -f "$lib/../.built/merged-$into" ] || return 0
  script="create $lib/lib$into.new"
  script="$script"$'\n'"addlib $lib/lib$into.a"
  local other; for other; do script="$script"$'\n'"addlib $lib/lib$other.a"; done
  printf '%s\nsave\nend\n' "$script" | llvm-ar -M
  mv "$lib/lib$into.new" "$lib/lib$into.a"; mkdir -p "$lib/../.built"; : > "$lib/../.built/merged-$into"
}
merge X11 xcb Xau Xdmcp
merge Xt SM ICE
merge Xaw7 Xmu Xext Xpm
# libXaw names its shared version as -lXaw; there is none here.
if [ -f "$lib/libXaw7.a" ]; then rm -f "$lib"/libXaw*.so*; ln -sf libXaw7.a "$lib/libXaw.a"; fi
# Motif draws text with Xft, which stands on fontconfig and FreeType.
merge Xm Xmu Xext Xft Xrender fontconfig freetype expat png16 jpeg z
