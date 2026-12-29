#!/bin/bash
# programs.sh <out>: programs built against the sets of ORIVON_LINUX_FROM (or the released ones) and run in Orivon:
# SDL_net, SDL_image's WebP and TIFF, an SVG picture read by GTK 4.
# Needs ORIVON, ORIVON_LINUX_CACHE, ImageMagick. A program is opened by ../../run-one.sh.
set -u
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1; out=$PWD
ORIVON_BUILD=fork node "$sdk" linux setup base gl sdl2 gtk4 > setup.log 2>&1 || { echo "not ok programs.setup $(tail -1 setup.log)"; exit 1; }
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"
pc () { PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs "$@"; }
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
if build svg "$here/svg.c" gtk4; then open svg > svg.txt; grep -q '^svg read 8x8' svg.txt && echo "ok gtk.svg.answers" || echo "not ok gtk.svg.answers $(tail -3 svg.txt | tr '\n' ' ')"; fi
