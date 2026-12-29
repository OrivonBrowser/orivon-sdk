#!/bin/bash
# programs.sh <out>: programs built against the sets of ORIVON_LINUX_FROM (or the released ones) and run in Orivon:
# SDL_net, SDL_image's WebP and TIFF, SDL 2 with desktop OpenGL, an SVG and a dark appearance in GTK 3 and GTK 4, core
# X fonts, and NEdit from its released source (NEDIT_TAR, nedit_5.7.orig.tar.gz).
# Needs ORIVON, ORIVON_LINUX_CACHE, ImageMagick. ../../run-one.sh opens a program, ORUN one with pictures.
set -u
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1; out=$PWD
: "${ORUN:=node $here/../../../orivon/open.mjs}"
ORIVON_BUILD=fork node "$sdk" linux setup base gl libgl x11 sdl2 gtk3 gtk4 > setup.log 2>&1 || { echo "not ok programs.setup $(tail -1 setup.log)"; exit 1; }
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"
pc () { PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs "$@"; }
chmod -R a+rwX "${ORIVON_LINUX_CACHE:?}"   # the run that opens a program is another user's
mkdir -p files; convert -size 4x4 xc:'#ff0000' -define webp:lossless=true files/red.webp; convert -size 4x4 xc:'#ff0000' -depth 8 files/red.tiff
build () { local name=$1 src=$2; shift 2; orivon-cc -O1 "$src" $(pc "$@") -o "$name.wasm" > "$name.log" 2>&1 || { echo "not ok programs.$name.build $(grep -m3 -E 'error|undefined' "$name.log" | tr '\n' ' ' | cut -c1-300)"; return 1; }; }
open () { # open <name> [files]
  echo '[{"type":"expect","text":"end","limit":120000}]' > steps.json
  chmod -R a+rX "$out"; mkdir -p "$out/run-$1"; chmod 777 "$out/run-$1"
  bash "$here/../../run-one.sh" "$out/$1.wasm" ${2:+--files "$2"} --script "$out/steps.json" --out "$out/run-$1" > "$1.run.log" 2>&1
  cat "$out/run-$1/output.txt" 2> /dev/null
}
cp "$here/../../libs/progs/p.h" .; cp "$here/../../libs/progs/sdlnet.c" .
if build sdlnet sdlnet.c SDL2_net sdl2; then open sdlnet > sdlnet.txt; grep -q 'sdlnet.tcp.recv 4 pong' sdlnet.txt && grep -q 'ended with exit code 0' sdlnet.txt && echo "ok sdl2.net.runs" || echo "not ok sdl2.net.runs $(tail -4 sdlnet.txt | tr '\n' ' ')"; fi
if build image "$here/image.c" SDL2_image sdl2; then open image "$out/files" > image.txt
  for i in 0 1; do grep -q "image $i 4x4 ffff0000" image.txt && echo "ok sdl2.image.$i" || echo "not ok sdl2.image.$i $(grep "image $i" image.txt)"; done; fi
# The SDK's pkg-config puts -lGL before EGL and OpenGL ES, which define the same names.
if orivon-cc -O1 "$here/sdlgl.c" $(node "$sdk" linux pkg-config --static --cflags --libs SDL2_net sdl2 gl) -o sdlgl.wasm > sdlgl.log 2>&1 || { echo "not ok programs.sdlgl.build $(grep -m3 -E 'error|undefined' sdlgl.log | tr '\n' ' ' | cut -c1-300)"; false; }; then open sdlgl > sdlgl.txt
  grep -q 'gl pixel 255 0 0 error 0' sdlgl.txt && grep -q 'net got x' sdlgl.txt && echo "ok out.sdl2.gl-net" || echo "not ok out.sdl2.gl-net $(tail -5 sdlgl.txt | tr '\n' ' ')"; fi
for gtk in 3 4; do
  [ $gtk = 3 ] && mod=gtk+-3.0 || mod=gtk4
  build gtk$gtk "$here/gtk-dark.c" $mod wayland-client || continue
  echo '[{"type":"expect","text":"state ","limit":120000},{"type":"sleep","ms":1500},{"type":"shot","name":"light"},{"type":"scheme","value":"dark"},{"type":"expect","text":"theme=Adwaita-dark","limit":30000},{"type":"sleep","ms":1500},{"type":"shot","name":"dark"}]' > steps.json
  mkdir -p run-gtk$gtk; chmod 777 run-gtk$gtk; chmod -R a+rX "$out" 2> /dev/null
  $ORUN "$out/gtk$gtk.wasm" --script "$out/steps.json" --size 800x600 --out "$out/run-gtk$gtk" > gtk$gtk.run.log 2>&1
  echo "out.gtk$gtk.svg-dark $(grep -E '^(svg|state)|did not' run-gtk$gtk/output.txt gtk$gtk.run.log | cut -d: -f2- | tr '\n' ' ' | cut -c1-300)"
done
if build xfont "$here/xfont.c" x11; then
  echo '[{"type":"expect","text":"end","limit":120000},{"type":"sleep","ms":1500},{"type":"shot","name":"fonts"}]' > steps.json
  mkdir -p run-xfont; chmod 777 run-xfont; $ORUN "$out/xfont.wasm" --script "$out/steps.json" --size 800x600 --out "$out/run-xfont" > xfont.run.log 2>&1
  [ "$(grep -c '^font . ascent' run-xfont/output.txt)" = 6 ] && echo "ok out.x11.fonts" || echo "not ok out.x11.fonts $(tail -5 run-xfont/output.txt | tr '\n' ' ')"; fi
if [ -n "${NEDIT_TAR:-}" ]; then
  rm -rf nedit; mkdir nedit; tar -xzf "$NEDIT_TAR" -C nedit --strip-components=1
  make -C nedit linux CC=orivon-cc CFLAGS="-O1 -DUSE_DIRENT $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --cflags x11 xt)" LIBS="-lXm -lXt -lX11 -lm" > nedit.log 2>&1
  if [ -f nedit/source/nedit ]; then cp nedit/source/nedit nedit.wasm
    echo '[{"type":"still","limit":60000},{"type":"click","x":300,"y":300},{"type":"type","text":"Hello from NEdit"},{"type":"sleep","ms":2000},{"type":"shot","name":"nedit"}]' > steps.json
    mkdir -p run-nedit; chmod 777 run-nedit; chmod a+rX nedit.wasm; $ORUN "$out/nedit.wasm" --script "$out/steps.json" --size 800x600 --out "$out/run-nedit" > nedit.run.log 2>&1; echo "out.x11.nedit built, ran rc $?"
  else echo "not ok out.x11.nedit.build $(grep -m3 -E 'rror|undefined' nedit.log | tr '\n' ' ' | cut -c1-300)"; fi
fi
