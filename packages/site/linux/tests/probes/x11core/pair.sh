#!/bin/bash
# pair.sh <out>: pair.c started twice on one display of a page, each by an X session of its own: both windows show, keys go to the one in
# front, and neither X server knows of the other. SDK, ORIVON and ORIVON_LINUX_CACHE as run.sh has them.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1/site/program" && cd "$1" && pwd)
(eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"; orivon-cc -O1 "$here/pair.c" $(orivon-pkg-config --static --cflags --libs x11) -o "$out/site/program/pair.wasm")
cd "$out/site"
echo '{ "name": "pair", "version": "1.0.0", "private": true, "type": "module" }' > package.json
echo '{ "orivonApiVersion": 0, "id": "test.orivon.ui.pair", "name": "pair", "version": "1.0.0", "entry": "index.html", "capabilities": {}, "linux": { "program": "program/pair.wasm", "build": false } }' > orivon.json
echo '<!doctype html><title>pair</title><style>html,body{margin:0;height:100%}</style><body><script type="module" src="page.js"></script>' > index.html
cat > page.js <<'J'
const library = '/orivon-linux/library.js'
const { openDisplay } = await import(/* @vite-ignore */ library)
const app = await (await fetch('/orivon-linux/app.json')).json()
const display = await openDisplay()
for (const own of [['one', '993333'], ['two', '336699']]) {
  display.spawn('/orivon-linux/app.wasm', [...app.args, ...own], { env: app.env, cwd: app.cwd, files: app.files, packs: app.packs, sha256: app.sha256, argv0: app.argv0 })
  await new Promise((resolve) => { setTimeout(resolve, 6000) })
}
J
node "$SDK" build > "$out/build.log" 2>&1 || { tail -5 "$out/build.log"; exit 1; }
echo '[{"type":"expect","text":"one: shown","limit":60000},{"type":"expect","text":"two: shown","limit":60000},{"type":"sleep","ms":1500},{"type":"shot","name":"both"},{"type":"key","key":"a"},{"type":"sleep","ms":800},{"type":"click","x":150,"y":100},{"type":"key","key":"b"},{"type":"sleep","ms":1000},{"type":"shot","name":"after"}]' > "$out/steps.json"
chmod -R a+rwX "$out"
bash "$here/../run-one.sh" --project "$out/site" --script "$out/steps.json" --size 640x480 --out "$out/tab" > "$out/tab.log" 2>&1 || true
said=$out/tab/output.txt
has () { grep -q -- "$2" "$said" && echo "ok pair.$1" || echo "not ok pair.$1 $(grep -E '^(one|two):' "$said" | tr '\n' '|' | cut -c1-300)"; }
has one-shown 'one: shown'; has two-shown 'two: shown'
grep -q 'two: shown.*marked by two$' "$said" && echo "ok pair.servers-of-their-own" || echo "not ok pair.servers-of-their-own $(grep 'two: shown' "$said")"
grep -qE '(one|two): key' "$said" && echo "ok pair.keys" || echo "not ok pair.keys nobody was given a key"
