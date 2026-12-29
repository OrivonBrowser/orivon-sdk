#!/bin/sh
# build.sh <out> <prefix of a fork build's sets>: the probes of the libraries' recipes, built as a developer would, with the
# kit's env set (orivon-sdk linux env). Each prints "ok <id>" or "not ok <id> <what was seen>" when run.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=${1:?out}; B=${2:?prefix}; mkdir -p "$out"; cd "$out"
export ORIVON_PREFIX="$B" PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR="$B/lib/pkgconfig:$B/share/pkgconfig:$ORIVON_KIT/sysroots/sysroot/lib/wasm32-wasi/pkgconfig"
wayland-scanner private-code /usr/share/wayland-protocols/staging/xdg-dialog/xdg-dialog-v1.xml dlg.c
wayland-scanner private-code /usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml shell.c
orivon-cc "$here/gtk4dialog.c" dlg.c shell.c -o gtk4dialog.wasm $(pkg-config --static --cflags --libs gtk4 wayland-client)
orivon-cc "$here/gtk3gl.c" -o gtk3gl.wasm -Wl,--wrap=eglCreateContext $(pkg-config --static --cflags --libs gtk+-3.0 epoxy wayland-client)
orivon-cc "$here/sdlimage.c" -o sdlimage.wasm $(pkg-config --cflags sdl2) -L"$B/lib" -lSDL2_image $("$B/bin/sdl2-config" --libs)
orivon-cc "$here/xfont.c" -o xfont.wasm $(pkg-config --static --cflags --libs x11)
