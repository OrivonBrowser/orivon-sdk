#!/bin/bash
# ncurses 6.4: terminfo for xterm, with the entries it needs compiled in. Linux uses the system's.
NAME=ncurses V=6.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/n/ncurses/ncurses_6.4%2b20240113.orig.tar.gz FILE=ncurses-6.4.tar.gz
SUM=37a12a0f8ae2605012c9a164dd286b0cfa02b51b5055836d09eb3d597fc351b1
. "$(dirname "$0")/common.sh"
linux () { built linux; }
# The headers of the folders name the ones above by their place: with -I of the folder itself, <curses.h> is the same file
# again. What Linux has under the plain names: -lncurses, -lcurses, -ltinfo, <ncursesw/curses.h> and `pkg-config ncurses`. A shared
# libncursesw brings libtinfo with it, so ours holds its objects.
linux_names () { # linux_names <prefix>
  local lib=$1/lib header dir n
  printf 'create %s\naddlib %s\naddlib %s\nsave\nend\n' "$lib/libncursesw.new" "$lib/libncursesw.a" "$lib/libtinfow.a" | llvm-ar -M || return 1
  mv "$lib/libncursesw.new" "$lib/libncursesw.a"
  for n in ncurses curses; do ln -sf libncursesw.a "$lib/lib$n.a"; done
  for n in form menu panel tinfo; do ln -sf "lib${n}w.a" "$lib/lib$n.a"; done
  for dir in ncurses ncursesw; do
    mkdir -p "$1/include/$dir"
    for header in curses ncurses ncurses_dll term termcap unctrl eti form menu panel; do
      [ ! -f "$1/include/$header.h" ] || echo "#include \"../$header.h\"" > "$1/include/$dir/$header.h"
    done
  done
  for n in ncurses form menu panel tinfo; do [ ! -f "$lib/pkgconfig/${n}w.pc" ] || cp "$lib/pkgconfig/${n}w.pc" "$lib/pkgconfig/$n.pc"; done
}
wasm () { auto_wasm_build BUILD_CC=cc --without-shared --without-debug --without-ada --without-cxx --without-cxx-binding --without-manpages --without-tests --without-progs --with-termlib --enable-pc-files --with-pkg-config-libdir=/usr/lib/pkgconfig --disable-db-install --with-fallbacks=xterm,xterm-256color,xterm-color,vt100,vt220,linux,dumb --with-tic-path=/usr/bin/tic --with-infocmp-path=/usr/bin/infocmp && linux_names "$DEPS"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
