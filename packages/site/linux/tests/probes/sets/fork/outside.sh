#!/bin/bash
# outside.sh <folder of built downloads> <work folder> [template...]: the templates as a stranger takes them, against a
# folder of downloads of one's own: `init`, this checkout's packages installed over the published ones (a package takes
# only the files its downloads.json names, so run libs/pack/downloads.mjs on the folder first), an empty cache,
# `npm start`, and the site opened in Orivon and answered. The page is opened by ../../run-one.sh.
set -eu
here=$(cd "$(dirname "$0")" && pwd); sdk=$(cd "$here/../../../../../../.." && pwd)
from=$(cd "$1" && pwd); mkdir -p "$2"; work=$(cd "$2" && pwd); shift 2
[ $# != 0 ] || set -- wayland opengl gtk4 sdl3
# The packages as a release publishes them: compiled, with the downloads.json the folder gave.
(cd "$sdk" && npm run -s build:packages > "$work/packages.log" 2>&1 && npm run -s stage:packages >> "$work/packages.log" 2>&1) || { echo "not ok template the packages did not build, see $work/packages.log"; exit 1; }
rm -f "$work"/*.tgz
for p in "$sdk"/out/release/*/; do (cd "$p" && npm pack -q --pack-destination "$work" > /dev/null); done
tgz=$(ls "$work"/orivon-*.tgz)
port=4781
for t; do
  port=$((port + 1)); dir=$work/$t; rm -rf "$dir"
  node "$sdk/packages/sdk/bin/orivon-sdk.js" init "$dir" --template "linux-$t" --yes > "$work/$t.init.log" 2>&1 || true   # its own install fails while this version is not published
  [ -f "$dir/package.json" ] || { echo "not ok template.$t init failed"; continue; }
  (cd "$dir" && npm install --no-audit --no-fund $tgz >> "$work/$t.init.log" 2>&1) || { echo "not ok template.$t the packages did not install"; continue; }
  (cd "$dir" && ORIVON_LINUX_CACHE=$work/cache-$t ORIVON_LINUX_FROM=$from exec setsid npx --no-install orivon-sdk start) > "$work/$t.start.log" 2>&1 &
  server=$!
  for i in $(seq 450); do grep -q 'Web3site ready' "$work/$t.start.log" && break; kill -0 $server 2> /dev/null || break; sleep 2; done
  url=$(sed -n 's/.*Web3site ready: open \([^ ]*\).*/\1/p' "$work/$t.start.log" | head -1)
  if [ -z "$url" ]; then echo "not ok template.$t start: $(tail -2 "$work/$t.start.log" | tr '\n' ' ' | cut -c1-200)"; kill -- -$server 2> /dev/null || true; continue; fi
  case $t in
    wayland) act='{"type":"click","x":400,"y":300},{"type":"key","key":"a"},{"type":"expect","text":"key ","limit":60000}' ;;
    opengl) act='{"type":"click","x":400,"y":300},{"type":"key","key":"Escape"},{"type":"expect","text":"ended with exit","limit":60000}' ;;
    sdl3) act='{"type":"click","x":400,"y":300},{"type":"key","key":"a"},{"type":"expect","text":"key A","limit":60000}' ;;
    gtk4) act='{"type":"type","text":"Ada"},{"type":"sleep","ms":500},{"type":"click","x":279,"y":163},{"type":"expect","text":"Hello, Ada","limit":60000}' ;;
    *) act='{"type":"sleep","ms":1000}' ;;
  esac
  echo "[{\"type\":\"still\",\"quiet\":250,\"limit\":19000},{\"type\":\"shot\",\"name\":\"first\"},$act,{\"type\":\"sleep\",\"ms\":1000},{\"type\":\"shot\",\"name\":\"after\"}]" > "$work/$t.steps.json"
  chmod a+r "$work/$t.steps.json"
  if bash "$here/../../run-one.sh" --url "$url" --script "$work/$t.steps.json" --size 800x600 --out "$work/$t.out" > "$work/$t.run.log" 2>&1; then echo "ok template.$t"; else echo "not ok template.$t $(tail -3 "$work/$t.run.log" | tr '\n' ' ' | cut -c1-300)"; fi
  kill -- -$server 2> /dev/null || true
done
