#!/bin/bash
# xterm 390, as Ubuntu builds it where that shows: UTF-8 and Xft fonts. Linux uses the system's.
NAME=xterm V=390 URL=http://archive.ubuntu.com/ubuntu/pool/universe/x/xterm/xterm_390.orig.tar.gz FILE=xterm-390.tar.gz
SUM=75117c3cc5174a09c425ef106e69404d72f5ef05e03a5da00aaf15792d6f9c0f
. "$(dirname "$0")/common.sh"
# What this builds is a program a page starts.
KEEP_PROGRAMS=yes
. "$(dirname "$0")/x11-program.sh"
linux () { built linux; }
wasm () {
  need wasm libXaw libXmu libXt libXft libXinerama libXpm ncurses || return 1
  # plink.sh relinks once for each library to see whether it is needed: with fork each link is minutes.
  printf '#!/bin/sh\nexec "$@"\n' > "$(tree_of)/plink.sh"
  # xterm starts its session where _POSIX_SOURCE is defined, which glibc does by itself and musl does not: without it the
  # shell's terminal is no controlling terminal.
  # Its test for a working grantpt has to run a program; the host's terminals are as Linux's, so its answer is given.
  program_build . 'CPPFLAGS="$CPPFLAGS -DHAVE_GRANTPT_PTY_ISATTY=1 -D_POSIX_SOURCE -D_GNU_SOURCE"' --enable-wide-chars --enable-256-color --disable-setuid --disable-setgid --without-utempter --enable-freetype --with-terminal-type=xterm-256color --with-app-defaults=/usr/share/X11/app-defaults 'LIBS="$(pkg-config --static --libs xaw7 xmu xft fontconfig xinerama xpm tinfow)"' && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
