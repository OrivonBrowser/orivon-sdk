#!/bin/bash
# run.sh <folder of downloads> <work folder>: the SDL 3 set of a folder of downloads, proven from an empty cache: built with
# desktop OpenGL; SDL's testgl, testsprite with the opengl renderer and testgpu_spinning_cube built by CMake as a developer
# builds them; one program that plays and records sound. Each runs in Orivon. Prints a line a check.
# Needs ORIVON, a built browser checkout, and SDK, the CLI of a checkout whose downloads.json names the folder's files
# (node libs/pack/downloads.mjs). llvm-nm of the kit, or NM.
set -u
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../../../.." && pwd)
from=$(cd "${1:?folder of downloads}" && pwd); mkdir -p "${2:?work folder}"; work=$(cd "$2" && pwd)
: "${ORIVON:?a built browser checkout}" "${SDK:?the CLI of the SDK under test}"
export ORIVON_LINUX_CACHE=$work/cache ORIVON_LINUX_FROM=$from ORIVON_BUILD=fork
node "$SDK" linux setup base gl libgl vulkan sdl3 > "$work/setup.log" 2>&1 || { echo "not ok sets.sdl3.setup $(tail -1 "$work/setup.log")"; exit 1; }
echo "ok sets.sdl3.setup"
eval "$(node "$SDK" linux env)"
NM=${NM:-llvm-nm}
if "$NM" "$ORIVON_PREFIX/lib/libSDL3.a" 2> /dev/null | grep -q orivon_libgl_proc; then echo "ok sets.sdl3.archive.desktop-gl"
else echo "not ok sets.sdl3.archive.desktop-gl no reference to orivon_libgl_proc"; fi

src=$work/src; [ -d "$src" ] || {
  curl -sSfL -o "$work/sdl3.tar.gz" https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-3.2.24 &&
    echo "66c374ee7f786abcd8592d18fc5b18b1e3f1c67e923867eee5f9c503cb253afd  $work/sdl3.tar.gz" | sha256sum -c --status - &&
    mkdir "$src" && tar -xzf "$work/sdl3.tar.gz" --strip-components=1 -C "$src"
} || { echo "not ok sets.sdl3.source SDL's source did not arrive"; exit 1; }
export PKG_CONFIG="orivon-pkg-config --static"
for kind in plain cube; do
  more=(); [ $kind = plain ] || more=(-DWITH_CUBE=ON "-DCMAKE_EXE_LINKER_FLAGS=$(orivon-pkg-config --static --libs vulkan)")
  { cmake -G Ninja -S "$here" -B "$work/$kind" -DSDL_TEST_DIR="$src/test" -DCMAKE_TOOLCHAIN_FILE="$ui/tool/cmake/sdl.cmake" -DCMAKE_BUILD_TYPE=Release "${more[@]}" &&
    ninja -C "$work/$kind" -j2; } > "$work/$kind.log" 2>&1 || echo "not ok sets.sdl3.build.$kind $(grep -m3 -E 'error|undefined' "$work/$kind.log" | tr '\n' ' ' | cut -c1-300)"
done
orivon-cc -O1 "$here/../../sdl/audio3.c" $(orivon-pkg-config --static --cflags --libs sdl3) -lm -o "$work/audio3.wasm" > "$work/audio.log" 2>&1 ||
  echo "not ok sets.sdl3.build.audio $(grep -m3 -E 'error|undefined' "$work/audio.log" | tr '\n' ' ' | cut -c1-300)"

for p in plain/testgl plain/testsprite cube/testgpu_spinning_cube; do [ ! -f "$work/$p" ] || cp "$work/$p" "$work/$p.wasm"; done
mkdir -p "$work/files"; cp "$src"/test/*.bmp "$src"/test/*.png "$work/files/" 2> /dev/null
chmod -R a+rwX "$work"
open () { # open <name> <program> <steps> [program arguments...]
  local name=$1 program=$2; echo "$3" > "$work/$name.steps.json"; shift 3
  rm -rf "$work/$name.out"; mkdir -p "$work/$name.out"; chmod -R a+rwX "$work/$name.out" "$work/$name.steps.json"
  bash "$here/../../run-one.sh" "$program" --files "$work/files" --script "$work/$name.steps.json" --size 800x600 --out "$work/$name.out" "$@" > "$work/$name.run.log" 2>&1
}
said () { cat "$work/$1.out/output.txt" 2> /dev/null; }
run='[{"type":"still","limit":30000},{"type":"sleep","ms":2000},{"type":"shot","name":"drawn"},{"type":"key","key":"Escape"},{"type":"expect","text":"ended with exit","limit":60000}]'
moving='[{"type":"sleep","ms":8000},{"type":"shot","name":"drawn"},{"type":"sleep","ms":700},{"type":"shot","name":"later"},{"type":"key","key":"Escape"},{"type":"expect","text":"ended with exit","limit":60000}]'
open testgl "$work/plain/testgl.wasm" "$moving"
said testgl | grep -q 'GL4ES' && echo "ok sets.sdl3.testgl $(said testgl | grep -m1 -E 'Version *:')" || echo "not ok sets.sdl3.testgl $(said testgl | tail -4 | tr '\n' ' ' | cut -c1-300)"
open sprite "$work/plain/testsprite.wasm" "$moving" -- --renderer opengl --info render
said sprite | grep -qE 'Current renderer:|Renderer opengl:' && said sprite | grep -q 'opengl' && ! said sprite | grep -qi "couldn't\|failed" && echo "ok sets.sdl3.renderer_gl" || echo "not ok sets.sdl3.renderer_gl $(said sprite | tail -4 | tr '\n' ' ' | cut -c1-300)"
open cube "$work/cube/testgpu_spinning_cube.wasm" "$moving"
said cube | grep -q 'ended with exit code 0' && ! said cube | grep -qi 'failed\|error' && echo "ok sets.sdl3.spinning_cube (look at cube.out)" || echo "not ok sets.sdl3.spinning_cube $(said cube | tail -4 | tr '\n' ' ' | cut -c1-300)"
# The steps of the SDL probes, clicking where this window stands: the compositor places it off the middle.
open audio "$work/audio3.wasm" "$(sed 's/"x":100,"y":100/"x":640,"y":360/' "$here/../../sdl/audio.steps.json")"
said audio | tr '\n' ' '; echo
said audio | grep -q 'driver pulseaudio' && said audio | grep -qE 'rate playing 4[5-9][0-9]{3}|rate playing 5[01][0-9]{3}' && said audio | grep -q '^bye\|bye$' && echo "ok sets.sdl3.sound" || echo "not ok sets.sdl3.sound"
