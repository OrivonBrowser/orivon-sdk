#!/bin/bash
# suite-tools.sh <folder of demos.sh> <dash.wasm> <out>: GTK's testsuite/tools/test-simplify in a tab: a shell there runs the
# gtk-builder-tool of suite.sh over each file, and what it writes is the .expected beside it. The shell is one built with the kit.
set -eu
s=$(cd "$1" && pwd) shell=$2 out=$3; here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out/files/bin"; cp -r "$s/src/testsuite/tools/simplify" "$out/files/"
cp "$s/suite/out/gtk-builder-tool.wasm" "$out/files/bin/gtk-builder-tool"; cp "$shell" "$out/files/bin/sh"; chmod -R a+rwX "$out"; chmod 755 "$out"/files/bin/*
echo '[{"type":"expect","text":"# done","limit":200000}]' > "$out/steps.json"
bash "$here/../run-one.sh" "$shell" --files "$out/files" --script "$out/steps.json" --timeout 250 --out "$out/tab" -- \
  -c 'cd simplify; for i in *.ui; do echo "== $i"; ../bin/gtk-builder-tool simplify $i 2> /dev/null; echo "rc $?"; done; echo "# done"; sleep 2' > "$out/run.log" 2>&1 || true
python3 - "$out" <<'P'
import re, sys
for m in re.finditer(r'== (\w+)\.ui\n(.*?)rc \d+', open(sys.argv[1] + '/tab/output.txt').read(), re.S):
    same = m[2] == open(f'{sys.argv[1]}/files/simplify/{m[1]}.expected').read()
    print(f'ok simplify.{m[1]}' if same else f'not ok simplify.{m[1]} {m[2][:200]!r}')
P
