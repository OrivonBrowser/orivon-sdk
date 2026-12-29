#!/bin/bash
# Motif 2.3.8: libXm, the widgets programs of CDE's time are written with, and libMrm, which loads the interfaces uil
# compiles. A .uid file is C structures as they lie in memory, so it comes from a 32-bit uil. Only the libraries and their headers are built: no
# mwm, no uil, no JPEG or PNG pictures; text through Xft, as Linux's. Linux uses the system's.
NAME=motif V=2.3.8 URL=http://archive.ubuntu.com/ubuntu/pool/universe/m/motif/motif_2.3.8.orig.tar.gz FILE=motif_2.3.8.tar.gz
SUM=859b723666eeac7df018209d66045c9853b50b4218cecadb794e2359619ebce7
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () {
  need wasm libXt libX11 libXext libSM libICE libXmu libXft xbitmaps || return 1
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  # configure looks for headers of other systems by name, which it refuses to do when cross compiling. makestrs writes the
  # tables of the library while it is built, so it is made for this computer.
  in_wasm "$dir" "ac_cv_file__usr_X_include_X11_X_h=no ac_cv_file__usr_X11R6_include_X11_X_h=no ac_cv_func_setpgrp_void=yes ./configure $CROSS --prefix=/usr --libdir=/usr/lib --sysconfdir=/etc --enable-static --disable-shared --disable-printing --enable-xft PKG_CONFIG='pkg-config --static' CFLAGS='-O2 -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-function-pointer-types' > configure.log 2>&1 \
    && cc -O2 -Wno-implicit-int -Wno-implicit-function-declaration -I. -Iinclude config/util/makestrs.c -o config/util/makestrs > make.log 2>&1 \
    && $MAKE_WASM -C include >> make.log 2>&1 && $MAKE_WASM -C lib/Xm >> make.log 2>&1 && $MAKE_WASM -C lib/Mrm >> make.log 2>&1 && make -C include install DESTDIR='$dir/stage' > install.log 2>&1 && make -C lib/Xm install DESTDIR='$dir/stage' >> install.log 2>&1 && make -C lib/Mrm install DESTDIR='$dir/stage' >> install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
