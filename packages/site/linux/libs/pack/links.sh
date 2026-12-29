#!/bin/bash
# links.sh <set> <prefix>: a small program is linked against a toolkit set before it is packed, so that a set no program can
# use is never published. build.sh's environment (the C library's, for wasixcc). Nothing is run.
set -eu
set_=${1:?links.sh <set> <prefix>}; prefix=${2:?prefix}
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no PKG_CONFIG_PATH=
export PKG_CONFIG_LIBDIR=$prefix/lib/pkgconfig:$prefix/share/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig
# GTK's window reaches the cursor reader and the protocol tables; SDL_image named alone reaches every picture format.
case $set_ in
  gtk3) printf '#include <gtk/gtk.h>\nint main(int c, char **v) { gtk_init(&c, &v); gtk_widget_show(gtk_window_new(GTK_WINDOW_TOPLEVEL)); return 0; }\n' > "$out/main.c"
    libs=$(pkg-config --static --cflags --libs gtk+-3.0 wayland-client) ;;
  gtk4) printf '#include <gtk/gtk.h>\nint main(void) { gtk_init(); gtk_window_present(GTK_WINDOW(gtk_window_new())); return 0; }\n' > "$out/main.c"
    libs=$(pkg-config --static --cflags --libs gtk4 wayland-client) ;;
  sdl2) printf '#include <SDL.h>\n#include <SDL_image.h>\nint main(int c, char **v) { SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO); return !IMG_Load("a.png"); }\n' > "$out/main.c"
    libs="$(pkg-config --cflags sdl2) -L$prefix/lib -lSDL2_image $("$prefix/bin/sdl2-config" --static-libs) -lsndfile -lm" ;;
  sdl3) printf '#include <SDL3/SDL.h>\n#include <SDL3/SDL_main.h>\nint main(int c, char **v) { return !SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO); }\n' > "$out/main.c"
    libs="$(pkg-config --static --cflags --libs sdl3) -lsndfile -lm" ;;
  *) echo "links.sh: no program for the set $set_" >&2; exit 64 ;;
esac
# shellcheck disable=SC2086
wasixcc "$out/main.c" -o "$out/main.wasm" $libs
echo "links.sh: a program links against $set_"
