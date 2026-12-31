#!/bin/bash
# run.sh [out]: builds the X window manager probes with the released x11 set and runs each in Orivon. A line per check:
# `ok <id>` or `not ok <id> <what was seen>`. Needs ORIVON (a built browser checkout), xvfb and dbus-run-session.
set -eu
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=$(mkdir -p "${1:-build/probes-x11core}" && cd "${1:-build/probes-x11core}" && pwd)
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"
for name in basic state ui sel kbd life ext stack look drag churn xdnd uni mode title latin; do
  libs=x11; [ "$name" != kbd ] || libs='x11 xi';  [ "$name" != mode ] || libs='x11 xrandr'; [ "$name" != look ] || libs='x11 xext xfixes'; [ "$name" != ext ] || libs='x11 xext xrender xfixes xdamage xcomposite'
  orivon-cc -O1 "$here/$name.c" -o "$out/$name.wasm" $(orivon-pkg-config --static --libs $libs)
done
# join.c starts a Wayland program beside itself.
mkdir -p "$out/join.files" "$out/gen"
xml=$ORIVON_PREFIX/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml; [ -f "$xml" ] || xml=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$out/gen/xdg-shell-client-protocol.h"; wayland-scanner private-code "$xml" "$out/gen/xdg-shell.c"
orivon-cc -O1 -w -I"$out/gen" -I"$here/../../run/clients" "$here/../../run/clients/clip.c" "$out/gen/xdg-shell.c" -o "$out/join.files/clip.wasm" $(orivon-pkg-config --static --libs wayland-client)
orivon-cc -O1 "$here/join.c" -o "$out/join.wasm" $(orivon-pkg-config --static --libs x11)
# tools.c: the ordinary X tools, unmodified, against two windows of its own.
bash "$here/tools.sh" "$out" >/dev/null
orivon-cc -O1 "$here/tools.c" -o "$out/tools.wasm" $(orivon-pkg-config --static --libs x11)
run () { # run <out name> <program> <steps> [open.mjs arguments]
  bash "$here/../run-one.sh" "$out/$2.wasm" --script "$here/$3" --size 800x600 --timeout 200 --out "$out/$1" "${@:4}" > "$out/$1.log" 2>&1 || echo "not ok run.$1 the run failed, see $out/$1.log"
  grep -E '^(ok|not ok|# )' "$out/$1/output.txt" || true
}
run basic basic done.json
run state state done.json
run ui-row ui ui-row.json
run ui-drag ui ui-drag.json
run sel sel sel.json
run kbd kbd kbd.json
run life life life.json
run ext ext done.json
run stack stack stack.json
run look look look.json
run drag drag drag.json
run churn churn churn.json
run join join join.json --files "$out/join.files"
run tools tools tools.json --files "$out/tools.files"
# xdnd.c: the "drop" step stands for a drag from the computer; its file is this folder's xdnd-file.txt.
sed "s|\"xdnd-file.txt\"|\"$here/xdnd-file.txt\"|" "$here/xdnd.json" > "$out/xdnd.json"
bash "$here/../run-one.sh" "$out/xdnd.wasm" --script "$out/xdnd.json" --size 800x600 --timeout 200 --out "$out/xdnd" > "$out/xdnd.log" 2>&1 || echo "not ok run.xdnd the run failed, see $out/xdnd.log"
grep -E '^(got|read|source:|target:)' "$out/xdnd/output.txt" || true
for want in 'got from-source' 'source: finished' 'got from-computer' 'read a file of this computer'; do
  grep -q "^$want" "$out/xdnd/output.txt" && echo "ok xdnd ($want)" || echo "not ok xdnd nothing says: $want"
done
run uni uni uni.json
run mode mode mode.json
run title title title.json   # look at title/titles.png: both title bars read as title.c writes them
run latin latin latin.json --files "$out/join.files" --timeout 260   # says "pasted café ü"
