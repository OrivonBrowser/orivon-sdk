#!/bin/bash
# foot.sh <out folder>: foot, unchanged, running clients/termdemo.c on its pseudo terminal, in a tab and on Linux, and both
# pictures compared. Needs the C library's env sourced, SHIM, ORIVON_B, FOOT (the foot.wasm of programs/foot.sh), foot and
# the DejaVu fonts on this computer. Weston draws the pointer into its picture and a page leaves it to the browser, so foot
# hides it while keys are typed, and the picture after typing is the one judged. Fails unless both ran, drew and agree.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); OUT=$(mkdir -p "${1:?a folder}" && cd "$1" && pwd); F=$OUT/files; mkdir -p "$F"
: "${FOOT:?the foot.wasm of programs/foot.sh}" "${BW_ROOT:?source the env of the C library first}"
cp /usr/share/fonts/truetype/dejavu/DejaVuSansMono*.ttf "$F/"
printf '<?xml version="1.0"?>\n<fontconfig><dir>/orivon/app</dir><cachedir>/tmp/fontcache</cachedir></fontconfig>\n' > "$F/fonts.conf"
# Linux reads the same settings, not this computer's: glyphs are hinted by them.
sed 's|/orivon/app<|/usr/share/fonts/truetype/dejavu<|' "$F/fonts.conf" > "$F/fonts-linux.conf"
printf 'font=DejaVu Sans Mono:pixelsize=15\ndpi-aware=no\n[cursor]\nblink=no\n[mouse]\nhide-when-typing=yes\n' > "$F/foot.ini"
cc -O2 "$HERE/clients/termdemo.c" -o "$F/termdemo"
WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 "$HERE/clients/termdemo.c" -o "$F/termdemo.wasm"
rm -f "$OUT/diff.png"; cp "$FOOT" "$OUT/foot.wasm"; chmod -R a+rwX "$OUT"
node "$HERE/open.mjs" "$OUT/foot.wasm" --files "$F" --env FONTCONFIG_FILE=/orivon/app/fonts.conf --env HOME=/tmp --env LANG=C.UTF-8 \
  --script "$HERE/steps/foot.json" --timeout 90 --out "$OUT/tab" -- -c /orivon/app/foot.ini /orivon/app/termdemo.wasm
bash "$HERE/linux.sh" "$(command -v foot)" --files "$F" --env FONTCONFIG_PATH=. --env FONTCONFIG_FILE=fonts-linux.conf --env HOME=/tmp --env LANG=C.UTF-8 --script "$HERE/steps/foot.json" --out "$OUT/linux" -- -c foot.ini ./termdemo
node "$HERE/verdict.mjs" "$OUT/tab"
node "$HERE/verdict.mjs" "$OUT/linux"
node "$HERE/compare.mjs" "$OUT/linux/typed.png" "$OUT/tab/typed.png" --diff "$OUT/diff.png"
