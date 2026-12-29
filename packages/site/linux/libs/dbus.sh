#!/bin/bash
# libdbus 1.14.10, for at-spi2-core. Its tests are run by the C library's recipe (programs/lang-glib/dbus.sh); Linux uses the system's.
NAME=dbus V=1.14.10 URL=http://archive.ubuntu.com/ubuntu/pool/main/d/dbus/dbus_1.14.10.orig.tar.xz FILE=dbus-1.14.10.tar.xz
SUM=ba1f21d2bd9d339da2d4aa8780c09df32fea87998b73da24f49ab9df1e36a50f
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
linux () { built linux; }
OPTS="--disable-selinux --disable-apparmor --disable-systemd --disable-libaudit --disable-launchd --without-x --disable-xml-docs --disable-doxygen-docs --disable-ducktype-docs --disable-tests --disable-modular-tests --with-dbus-session-bus-listen-address=unix:tmpdir=/tmp"
wasm () {
  need wasm expat || return 1
  [ $KIND != eh ] || { library_alone; return; }
  auto_wasm_build $OPTS EXPAT_CFLAGS=-I"$DEPS/include" EXPAT_LIBS="'-L$DEPS/lib -lexpat'"
}
# The build with C++ exceptions has no fork(), which the bus daemon and libdbus' autolaunch call: the library alone is built,
# fork() left as an undeclared function that the program's own link answers (libs/qt/nofork.c).
library_alone () {
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "./configure $CROSS --prefix=/usr --libdir=/usr/lib --sysconfdir=/etc --localstatedir=/var --enable-static --disable-shared $OPTS CFLAGS='-O2 -Wno-error=implicit-function-declaration' EXPAT_CFLAGS=-I'$DEPS/include' EXPAT_LIBS='-L$DEPS/lib -lexpat' > configure.log 2>&1 && $MAKE_WASM -C dbus > make.log 2>&1 && make -C dbus install DESTDIR='$dir/stage' > install.log 2>&1 && make install-pkgconfigDATA install-cmakeconfigDATA DESTDIR='$dir/stage' >> install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  # A fork() that fails stands in the library itself, so that every program linked with it has one.
  cp "$LIBS/qt/nofork.c" "$dir/"; own "$dir/nofork.c"
  in_wasm "$dir" "wasixcc -O2 -c nofork.c -o nofork.o && llvm-ar rs stage/usr/lib/libdbus-1.a nofork.o" > "$dir/nofork.log" 2>&1 || { first_errors "$dir/nofork.log"; return 1; }
  install_stage "$dir/stage" && built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
