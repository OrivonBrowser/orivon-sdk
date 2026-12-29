#!/bin/bash
# wire.sh <out>: broken requests of wire.c, one connection each, here against weston and in Orivon; a line `ok wire.<case>` when the
# tab answers as Linux does. Needs the kit's variables (`eval "$(orivon-sdk linux env)"`), ORIVON and weston.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd)
# Broken requests: Linux's answers (weston) are the expectation.
# Weston's socket wants a folder closed to others; the rest stays open to the user the tab runs as.
mkdir -p "$out/wire" "$out/runtime" && chmod 700 "$out/runtime"
gcc -O1 -w -o "$out/wire/wire" "$here/wire.c"
XDG_RUNTIME_DIR=$out/runtime sh -c 'timeout 60 weston --backend=headless --socket=probe --idle-time=0 > "$1/weston.log" 2>&1 & w=$!; sleep 3; WAYLAND_DISPLAY=probe timeout 40 "$1/wire" > "$1/linux.txt" 2> "$1/linux.err"; kill $w' sh "$out/wire"
orivon-cc -O1 -w "$here/wire.c" -o "$out/wire/wire.wasm"
echo '[{"type":"expect","text":"done","limit":60000}]' > "$out/wire/steps.json"
bash "$here/../run-one.sh" "$out/wire/wire.wasm" --script "$out/wire/steps.json" --out "$out/wire/tab" --timeout 100 > "$out/wire/tab.log" 2>&1 || true
grep '^case\|^done' "$out/wire/tab/output.txt" > "$out/wire/tab.txt" || true
while read -r _ id rest; do
  [ "$id" ] || continue
  seen=$(grep "^case $id " "$out/wire/tab.txt" || echo nothing)
  [ "$seen" = "case $id $rest" ] && echo "ok wire.$id" || echo "not ok wire.$id linux: $rest | tab: ${seen#case $id }"
done < <(grep '^case' "$out/wire/linux.txt")
