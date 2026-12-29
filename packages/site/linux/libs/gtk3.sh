#!/bin/bash
# GTK 3.24.43 with the Wayland backend, the file print backend, its demos and its test suite. Everything a program could load as
# a module is built in, because a static program loads none.
NAME=gtk3 V=3.24.43 URL=https://codeload.github.com/GNOME/gtk/tar.gz/refs/tags/3.24.43 FILE=gtk-3.24.43.tar.gz
SUM=ab197f76719fc875067671247533f8e5bd2bc090568ec17317de410d06397b7f
. "$(dirname "$0")/common.sh"
. "$LIBS/../tests/gtk/suites.sh"
. "$LIBS/exports/egl.sh"
OPTS="-Dx11_backend=false -Dwayland_backend=true -Dintrospection=false -Dcolord=no -Dprint_backends=file -Ddemos=${GTK_DEMOS:-true} -Dexamples=false -Dtests=true"
# The native judge is built against this machine's libraries, as a Linux program is.
linux () { meson_linux_build $OPTS; }
# The file print backend can only be built as a module, which a static program cannot load: everything else is installed
# without it, and a program finds no printer. A stand-in file lets meson install the rest.
install_rest () {
  local dir module=modules/printbackends/libprintbackend-file.so; dir=$(wdir)
  [ -f "$dir/build/gtk/libgtk-3.a" ] && [ ! -e "$dir/build/$module" ] || return 1
  : > "$dir/build/$module"; own "$dir/build/modules"
  in_wasm "$dir" "meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" && find "$dir/stage" -name 'libprintbackend*' -delete && install_stage "$dir/stage" && built
}
# The demos find their signal handlers by name, as GtkBuilder does in any program: their tables are linked in.
demo_handlers () {
  [ "${GTK_DEMOS:-true}" = true ] || return 0
  local demo ui; . "$LIBS/exports/relink.sh"
  for demo in widget-factory/gtk3-widget-factory gtk-demo/gtk3-demo; do
    ui=$(cd "$(tree_of)" && ls demos/"${demo%/*}"/*.ui)
    relink_with_dlsyms "demos/$demo" $ui gtk/libgtk-3.a gdk/libgdk-3.a || return 1
  done
}
wasm () { need wasm glib cairo pango fribidi harfbuzz atk gdk-pixbuf libepoxy xkbcommon wayland wayland-protocols fontconfig && egl_libraries && { meson_wasm_build $OPTS -Dbuiltin_immodules=all -Dtests=false || install_rest; } && demo_handlers; }
test_linux () { weston_tests; }
test_host () { meson_tests wasm; }
fetch_step () { meson_fetch && without_export_names "$(tree_of)"; }
run_recipe "$@"
