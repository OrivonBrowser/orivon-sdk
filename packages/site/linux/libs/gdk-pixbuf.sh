#!/bin/bash
# gdk-pixbuf 2.42.12 with every loader built in (nothing is loaded at run time): PNG, JPEG, TIFF, GIF, BMP, ICO and others. Its tests
# run on both.
NAME=gdk-pixbuf V=2.42.12 URL=https://codeload.github.com/GNOME/gdk-pixbuf/tar.gz/refs/tags/2.42.12 FILE=gdk-pixbuf-2.42.12.tar.gz
SUM=d41966831b3d291fcdfe31f683bea4b3f03241d591ddbe550b5db873af3da364
. "$(dirname "$0")/common.sh"
OPTS="-Dbuiltin_loaders=all -Dpng=enabled -Djpeg=enabled -Dtiff=enabled -Dintrospection=disabled -Dman=false -Dtests=true -Dinstalled_tests=false -Dgio_sniffing=false -Dothers=enabled"
[ $ORIVON_TESTS = yes ] || OPTS="$OPTS -Dtests=false"
linux () { need linux glib && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm glib libpng libjpeg-turbo tiff && need linux glib && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
# Upstream builds no tests in a cross build: a program of our own saves and loads each format, and must print what Linux prints.
test_host () {
  local dir; dir=$(wdir)-load; fresh_dir "$dir"; cp "$LIBS/tests/pixbuf-load.c" "$dir/"; own "$dir"
  run_linux "cp '$dir/pixbuf-load.c' . && cc pixbuf-load.c \$(pkg-config --static --cflags --libs gdk-pixbuf-2.0) -o pixbuf-load && ./pixbuf-load > load.expected" || return 1
  wasm_env_file; host_env "$dir"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; WASIXCC_RUN_WASM_OPT=yes wasixcc -O1 pixbuf-load.c \$(pkg-config --static --cflags --libs gdk-pixbuf-2.0) -o pixbuf-load && '$HERE/hostrun' ./pixbuf-load > load.out" &&
    diff "$(ldir)/load.expected" "$dir/load.out" && cat "$dir/load.out" && echo "pixbuf loaders: PASS"
}
run_recipe "$@"
