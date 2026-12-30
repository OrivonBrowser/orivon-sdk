# gtk4-tests.sh: GTK 4 tests with the released kit; SDK and GTKSRC name orivon-sdk and the GTK 4.16.12 source.
export ORIVON_BUILD=fork; eval "$(node $SDK linux env)"; S=$GTKSRC; I=$ORIVON_PREFIX/include/gtk-4.0; T=$S/testsuite
F="-O1 -w -DGTK_COMPILATION -DGDK_COMPILATION -D_GNU_SOURCE -I$NATIVE -I$I/gdk -I$I/gsk -I$I/gtk -I$S -I$S/testsuite"
LIBS="$(orivon-pkg-config --static --cflags --libs gtk4 gtk4-unix-print) -lm -Wl,--allow-multiple-definition"
b () { n=$1; shift; orivon-cc $F "$@" -o $n.wasm $LIBS > $n.log 2>&1 || { echo "not built $n: $(grep -m2 -E 'error|undefined' $n.log)"; }; }
b composetable $T/gtk/composetable.c $T/testutils.c
b icontheme $T/gtk/icontheme.c
b recentmanager $T/gtk/recentmanager.c
b treemodel $T/gtk/treemodel.c $T/gtk/liststore.c $T/gtk/treestore.c $T/gtk/filtermodel.c $T/gtk/modelrefcount.c $T/gtk/sortmodel.c $T/gtk/gtktreemodelrefcount.c
ls *.wasm
