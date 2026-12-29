#!/bin/bash
# collect.sh [folder]: what build-all.sh built, laid out as matrix.mjs reads it: <file>.wasm, <file>.files/ (what the program
# ships, seen at /) and native/<file>, the same source built for this machine. What is not built is left
# out and named.
set -u
UI=$(cd "$(dirname "$0")/../.." && pwd); OUT=${1:-$W/dist/all}; DEPS=$W/deps/fork
P=$W/build/programs/fork; S=$W/build/sdl/fork
rm -rf "$OUT"; mkdir -p "$OUT/native"
missing () { echo "not built: $1"; }
wasm () { if [ -f "$2" ]; then cp "$2" "$OUT/$1.wasm"; else missing "$1"; fi; }
native () { [ -x "$2" ] && cp "$2" "$OUT/native/$1"; }
files () { mkdir -p "$OUT/$1.files"; [ -d "$2" ] && cp -a "$2/." "$OUT/$1.files/"; }

for name in shm input popup anim clip peer weston-simple-shm all; do
  wasm $name "$W/build/clients-wasm/$name.wasm"; native $name "$W/build/clients-linux/$name"
done

# foot shows termdemo on its terminal, with a font of its own and a cursor that does not blink, as tests/run/foot.sh sets it up.
wasm foot "$W/build/fork/programs/foot.wasm"
if [ -f "$OUT/foot.wasm" ]; then
  F=$OUT/foot.files; mkdir -p "$F"; cp -a "$W/build/fork/programs/foot.files/." "$F/"
  cp /usr/share/fonts/truetype/dejavu/DejaVuSansMono*.ttf "$F/"
  printf '<?xml version="1.0"?>\n<fontconfig><dir>/orivon/app</dir><cachedir>/tmp/fontcache</cachedir></fontconfig>\n' > "$F/fonts.conf"
  printf 'font=DejaVu Sans Mono:pixelsize=15\ndpi-aware=no\n[cursor]\nblink=no\n' > "$F/foot.ini"
  cc -O2 "$UI/tests/run/clients/termdemo.c" -o "$F/termdemo"
  WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 "$UI/tests/run/clients/termdemo.c" -o "$F/termdemo.wasm"
fi

wasm mpv "$W/build/fork/programs/mpv.wasm"
if [ -f "$OUT/mpv.wasm" ]; then
  files mpv "$W/build/fork/programs/mpv.files"
  native mpv "$W/deps/linux/bin/mpv"
  # The same program through OpenGL, with ten seconds of 1280x720 and a tone.
  files mpv-gpu "$W/build/fork/programs/mpv.files"
  ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=1280x720:rate=30:duration=10 -f lavfi -i sine=beep_factor=4:duration=10 \
    -c:v mpeg4 -b:v 3M -c:a aac -shortest "$OUT/mpv-gpu.files/clip720.mp4"
fi

for name in testsprite testwm testgles2; do
  wasm $name "$S/sdl3-wasm/build/test/$name"; native $name "$S/sdl3-linux/build/test/$name"
  files $name "$S/sdl3-wasm/build/test"
  find "$OUT/$name.files" -mindepth 1 ! -name '*.bmp' ! -name '*.hex' ! -name '*.wav' -exec rm -rf {} + 2> /dev/null
done

for name in chocolate-doom scummvm vkcube vkquake; do
  wasm $name "$W/dist/$name/app.wasm"; files $name "$W/dist/$name/share"
done
native chocolate-doom "$P/choc-linux/build/src/chocolate-doom"
native scummvm "$P/scummvm-linux/src/scummvm"
native vkcube "$P/vkcube-linux/vkcube"
native vkquake "$P/vkquake-linux/build/vkquake"

# SDL's testsprite2, es2gears and glmark2.
wasm testsprite2 "$W/dist/testsprite2/app.wasm"; files testsprite2 "$W/dist/testsprite2/share"
native testsprite2 "$P/testsprite2-linux/testsprite2"
wasm es2gears "$W/build/gears/es2gears.wasm"; native es2gears.linux "$W/build/gears/es2gears.linux"
wasm glmark2-es2-wayland "$W/build/eh/glmark2-wasm/stage/usr/bin/glmark2-es2-wayland"
[ -f "$OUT/glmark2-es2-wayland.wasm" ] && { mkdir -p "$OUT/glmark2-es2-wayland.files/data"; cp -a "$W/build/eh/glmark2-wasm/src/data/." "$OUT/glmark2-es2-wayland.files/data/"; }

# GTK programs: the data of its libraries (programs/gtk-data.sh) is each one's files.
GTK=$W/build/fork
gtk () { # gtk <name> <built program>
  wasm "$1" "$2"; [ -f "$OUT/$1.wasm" ] || return 0
  # What the program's own build installs (schemas, icons) stands beside what its libraries do.
  local own=${2%/build/*}/stage/usr/share
  [ -d "$own" ] || own=
  mkdir -p "$OUT/$1.files"
  bash "$UI/programs/gtk-data.sh" "$DEPS" "$OUT/$1.files/share" $own > "$W/build/gtk-data-$1.log" 2>&1 || echo "no data for $1: $W/build/gtk-data-$1.log"
}
gtk mousepad "$GTK/mousepad-wasm/mousepad/mousepad"
for name in gtk3-widget-factory:gtk3-wasm/build/demos/widget-factory/gtk3-widget-factory gtk3-demo:gtk3-wasm/build/demos/gtk-demo/gtk3-demo \
  gtk4-widget-factory:gtk4-wasm/build/demos/widget-factory/gtk4-widget-factory gtk4-demo:gtk4-wasm/build/demos/gtk-demo/gtk4-demo \
  gnome-calculator:gnome-calculator-wasm/build/src/gnome-calculator; do
  gtk "${name%%:*}" "$GTK/${name#*:}"
done

# Qt programs of programs/qt.sh, pentobi.sh and qbittorrent.sh.
for name in qt-gallery qt-quick qt-controls pentobi featherpad qbittorrent; do
  wasm $name "$W/dist/$name/app.wasm"; [ -f "$OUT/$name.wasm" ] && files $name "$W/dist/$name/share"
done

# X programs: the launcher is the program, and the X server, the program it starts and their data are its files.
if [ -f "$DEPS/bin/xsession" ] && [ -f "$DEPS/bin/Xwayland" ]; then
  cp "$DEPS/bin/xsession" "$OUT/xsession.wasm"
  for name in xterm xcalc xclock xeyes; do
    [ -f "$DEPS/bin/$name" ] || { missing $name; continue; }
    R=$OUT/$name.files; mkdir -p "$R/usr/bin" "$R/usr/share/X11"
    for each in Xwayland xkbcomp $name; do cp "$DEPS/bin/$each" "$R/usr/bin/"; done
    for data in xkb locale XErrorDB app-defaults; do [ -e "$DEPS/share/X11/$data" ] && cp -rL "$DEPS/share/X11/$data" "$R/usr/share/X11/"; done
    native $name "$(command -v $name)"
  done
  [ -f "$OUT/xterm.files/usr/bin/xterm" ] && { cp "$OUT/foot.files/termdemo" "$OUT/foot.files/termdemo.wasm" "$OUT/xterm.files/" 2> /dev/null ||
    { cc -O2 "$UI/tests/run/clients/termdemo.c" -o "$OUT/xterm.files/termdemo"; WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 "$UI/tests/run/clients/termdemo.c" -o "$OUT/xterm.files/termdemo.wasm"; }; }
else missing xwayland; fi
ls "$OUT"/*.wasm 2> /dev/null | sed 's|.*/||' | tr '\n' ' '; echo
