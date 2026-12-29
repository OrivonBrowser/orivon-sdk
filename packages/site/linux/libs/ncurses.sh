#!/bin/bash
# ncurses 6.4: terminfo for xterm, with the entries it needs compiled in. Linux uses the system's.
NAME=ncurses V=6.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/n/ncurses/ncurses_6.4%2b20240113.orig.tar.gz FILE=ncurses-6.4.tar.gz
SUM=37a12a0f8ae2605012c9a164dd286b0cfa02b51b5055836d09eb3d597fc351b1
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { auto_wasm_build BUILD_CC=cc --without-shared --without-debug --without-ada --without-cxx --without-cxx-binding --without-manpages --without-tests --without-progs --with-termlib --enable-pc-files --with-pkg-config-libdir=/usr/lib/pkgconfig --disable-db-install --with-fallbacks=xterm,xterm-256color,xterm-color,vt100,vt220,linux,dumb --with-tic-path=/usr/bin/tic --with-infocmp-path=/usr/bin/infocmp; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
