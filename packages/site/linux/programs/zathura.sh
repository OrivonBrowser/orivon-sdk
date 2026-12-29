#!/bin/bash
# zathura 0.5.4 (Zlib) with zathura-pdf-poppler 0.3.3 (Zlib): the PDF viewer, its plugin linked in (programs/linked/zathura-pdf.c).
# The releases Ubuntu 24.04 ships, which is the Linux twin. fetch | wasm | data: writes $W/dist/zathura.
# Run it with `-p /orivon/app/share/zathura-plugins` and the environment of programs/gtk-env.sh.
set -u
NAME=zathura V=0.5.4 URL=http://archive.ubuntu.com/ubuntu/pool/universe/z/zathura/zathura_0.5.4.orig.tar.xz FILE=zathura-0.5.4.tar.xz
SUM=a3037f7aa94d4096bfd97069f62ffcdca9f06431e8663548c1cd6b945c556f32
. "$(dirname "$0")/../libs/common.sh"
DIST=${DIST_DIR:-$W/dist}/zathura
PROGRAMS=$LIBS/../programs
ZPP=zathura-pdf-poppler-0.3.3
OPTS="-Dsqlite=disabled -Dsynctex=disabled -Dseccomp=disabled -Dmanpages=disabled -Dconvert-icon=disabled -Dtests=disabled"
fetch_step () {
  source_tree "$(tree_of)" || return 1
  URL=https://codeload.github.com/pwmt/zathura-pdf-poppler/tar.gz/refs/tags/0.3.3 FILE=$ZPP.tar.gz \
    SUM=bff865c712920c64d1393f87811b66bf79909fa7ee82364cf0cde7d5552613ea NAME=zathura-pdf-poppler source_tree "$SRC_DIR/$ZPP"
}
linux () { built linux; }
# meson looks for a static libmagic only in the compiler's own folders: the libraries are asked for as shared ones, which are
# the archives all the same, and pkg-config is told to name what a static link needs.
eval "z_$(declare -f cross_file)"
cross_file () { z_cross_file "$1"; sed -i "s/^pkg-config = 'pkg-config'/pkg-config = ['pkg-config', '--static']/" "$1"; }
# zathura is built once for its headers, then the plugin's objects are compiled and the program linked again with them.
plugin () {
  local dir; dir=$(wdir); cp -a "$SRC_DIR/$ZPP/zathura-pdf-poppler" "$PROGRAMS/linked/zathura-pdf.c" "$dir/"; own "$dir"
  in_wasm "$dir" "cd '$dir' && mkdir -p obj && flags=\"-O2 -D_DEFAULT_SOURCE -DVERSION_MAJOR=0 -DVERSION_MINOR=3 -DVERSION_REV=3 -I'$dir/stage/usr/include' \$(pkg-config --cflags poppler-glib girara-gtk3 gtk+-3.0 gmodule-2.0)\" && for f in zathura-pdf-poppler/*.c zathura-pdf.c; do wasixcc \$flags -c \$f -o obj/\$(basename \$f .c).o || exit 1; done && llvm-ar rcs obj/libpdf.a obj/*.o" > "$dir/plugin.log" 2>&1 || { first_errors "$dir/plugin.log"; return 1; }
  local libs; libs=$(PKG_CONFIG_LIBDIR=$DEPS/lib/pkgconfig:$DEPS/share/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig pkg-config --static --libs poppler-glib | tr '\n' ' ')
  # meson's own link line, with the plugin and what it stands on after it: given to meson instead, they would break its checks.
  local link; link=$(ninja -C "$dir/build" -t commands zathura | tail -1)
  local extra="-Wl,--wrap=g_module_open,--wrap=g_module_symbol,--wrap=g_module_close -Wl,--whole-archive '$dir/obj/libpdf.a' -Wl,--no-whole-archive $libs -lstdc++ -lz"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; cd build && rm -f zathura && WASIXCC_RUN_WASM_OPT=yes $link $extra > ../relink.log 2>&1" || { first_errors "$dir/relink.log"; return 1; }
}
wasm () {
  need wasm gtk3 girara json-glib file poppler && meson_wasm_build $OPTS -Dprefer_static=false && plugin || return 1
  mkdir -p "$DIST" && cp "$(wdir)/build/zathura" "$(wdir)/app.wasm" && node "$LIBS/../scripts/small.mjs" "$(wdir)/app.wasm" "$DIST"
}
# What the program reads beside itself: GTK's data, and a folder that holds a file named as the plugin's, which is all zathura
# looks for before it asks for the module.
data () {
  bash "$PROGRAMS/gtk-data.sh" "$DEPS" "$DIST/share" && mkdir -p "$DIST/share/zathura-plugins" && : > "$DIST/share/zathura-plugins/libpdf-poppler.so" &&
    # libmagic has no database here: the type is told from the name, by this machine's MIME database where the libraries brought none.
    { mkdir -p "$DIST/share/mime" && cp -n /usr/share/mime/mime.cache /usr/share/mime/globs2 /usr/share/mime/aliases /usr/share/mime/subclasses "$DIST/share/mime/"; }
}
test_linux () { :; }
test_host () { :; }
for step in "${@:?fetch|wasm|data}"; do
  case $step in data) data ;; *) run_recipe "$step" ;; esac || exit 1
done
