#!/bin/bash
# sdl-load.sh [out folder]: a CMake project that loads Vulkan through SDL, built with the released kit and run in Orivon.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); L=$(cd "$HERE/../../../.." && pwd); OUT=${1:-$(mktemp -d)}; mkdir -p "$OUT"
rm -rf "$OUT/sdl-vulkan"; cp -r "$HERE/sdl-load" "$OUT/sdl-vulkan"
(cd "$OUT/sdl-vulkan" && timeout -k 5 300 node -e "import('$L/tool.js').then((t) => t.buildProgram('.', { say: console.log }))" > build.log 2>&1)
printf '[{"type":"sleep","ms":6000}]' > "$OUT/steps.json"
OTIME=250 bash "$HERE/../../run-one.sh" "$OUT/sdl-vulkan/program/sv.wasm" --script "$OUT/steps.json" --out "$OUT/sdl-vulkan/run" > "$OUT/sdl-vulkan/open.log" 2>&1 || true
grep -E '^(ok|not ok) ' "$OUT/sdl-vulkan/run/output.txt" || echo "not ok sdl-vk load no output"
