#!/bin/sh
# suite-css.sh <folder of demos.sh>: GTK's testsuite gdk, css, a11y and reftests in one program (one link), built with the
# released kit and set: <folder>/css/out/suites.wasm, whose first argument names the test ("suites reftest --tap ...").
set -eu
out=$(cd "$1" && pwd); here=$(cd "$(dirname "$0")" && pwd); SDK=${SDK:-$here/../../../../../sdk/bin/orivon-sdk.js}
s=$out/css; t=$out/src/testsuite; rm -rf "$s/proj"; mkdir -p "$s/proj" "$s/out"
cp "$out/src/proj/config.h" "$s/proj/config.h"; cp -r "$t/gdk" "$t/css" "$t/a11y" "$t/reftests" "$s/proj/"
# A toplevel's own pixels are undefined on Wayland once its buffer is committed (black or not, by when it is released),
# so the reftests compare what the widgets draw instead. Judge Linux with the same change.
sed -i 's/snapshot_widget (window, SNAPSHOT_WINDOW)/snapshot_widget (window, SNAPSHOT_DRAW)/' "$s/proj/reftests/reftest-snapshot.c"
{
  echo "project('gtk3css', 'c')"
  echo "gnome = import('gnome')"
  echo "deps = [dependency('gtk+-3.0'), dependency('gtk+-unix-print-3.0'), dependency('gmodule-export-2.0'), meson.get_compiler('c').find_library('m', required: false)]"
  echo "inc = include_directories('.', 'reftests')"
  echo "libs = []"
  names=
  add () { # add <name> <source>...
    n=$1; id=$(echo "$n" | tr - _); shift; list=$(printf "'%s'," "$@"); names="$names $n"
    # Some a11y programs name their descriptions alike.
    echo "libs += static_library('t_$id', [$list], c_args: ['-Dmain=main_$id', '-Dtree_ui=tree_ui_$id', '-Dlist_ui=list_ui_$id', '-DGETTEXT_PACKAGE=\"gtk30\"', '-DGTK_VERSION=\"3.24.43\"'], include_directories: inc, dependencies: deps)"
  }
  for n in cairo display encoding keysyms rectangle rgba seat visual; do add "$n" "gdk/$n.c"; done
  add css-api css/api.c; add css-parser css/parser/test-css-parser.c; add css-nodes css/nodes/test-css-nodes.c
  # The style test reads resources of its own.
  echo "libs += static_library('style_res', gnome.compile_resources('style_res', 'css/style/test-css-style.gresource.xml', source_dir: 'css/style', c_name: 'style_res'), dependencies: deps)"
  add css-style css/style/test-css-style.c
  add a11y a11y/accessibility-dump.c
  for n in children derive misc text tree-performance tree-relationships util value; do add "a11y-$n" "a11y/$n.c"; done
  add reftest reftests/gtk-reftest.c reftests/reftest-compare.c reftests/reftest-module.c reftests/reftest-snapshot.c
  {
    echo '#include <stdio.h>'; echo '#include <string.h>'
    for n in $names; do echo "int main_$(echo "$n" | tr - _) (int, char **);"; done
    echo 'int main (int argc, char **argv) {'
    echo '  if (argc > 1) {'
    for n in $names; do echo "    if (!strcmp (argv[1], \"$n\")) return main_$(echo "$n" | tr - _) (argc - 1, argv + 1);"; done
    echo '  }'
    printf '%s\n' '  fprintf (stderr, "no such test\n"); return 2; }'
  } > "$s/proj/dispatch.c"
  echo "executable('suites', 'dispatch.c', link_whole: libs, dependencies: deps)"
} > "$s/proj/meson.build"
# The first window of a program fills the tab, which no Linux desktop does: a window shown first keeps the tests' own
# windows at their natural size.
sed -i 's/^  enforce_default_settings ();$/&\n  { GtkWidget *first = gtk_window_new (GTK_WINDOW_TOPLEVEL); gtk_widget_show (first); while (gtk_events_pending ()) gtk_main_iteration (); }/' "$s/proj/reftests/gtk-reftest.c"
# The sets hold no SVG reader, so the theme's SVG marks warn, and a test with fatal warnings would stop at the first.
sed -i 's/gtk_test_init (.*);$/&\n  g_log_set_always_fatal (G_LOG_LEVEL_ERROR);/' "$s/proj/a11y/accessibility-dump.c" "$s/proj/css/style/test-css-style.c" "$s/proj/a11y/tree-relationships.c" "$s/proj/reftests/gtk-reftest.c"
# A failing reftest leaves its pictures in the tab: they are printed, so that they can be looked at.
sed -i 's/g_assert (cairo_surface_write_to_png (surface, filename) == CAIRO_STATUS_SUCCESS);/&\n  { char *d; gsize n; if (g_file_get_contents (filename, \&d, \&n, NULL)) { char *b = g_base64_encode ((guchar *) d, n); printf ("PNG %s %s %s\\n", test_name, extension, b); g_free (b); g_free (d); } }/' "$s/proj/reftests/gtk-reftest.c"
eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; export PKG_CONFIG="orivon-pkg-config --static"
rm -rf "$s/build"
meson setup "$s/build" "$s/proj" --cross-file "$ORIVON_KIT/share/orivon.meson" -Ddefault_library=static -Dprefer_static=true --buildtype=release
ninja -C "$s/build" -j2 -k 0
cp "$s/build/suites" "$s/out/suites.wasm"
