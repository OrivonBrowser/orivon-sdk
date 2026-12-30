#!/bin/bash
# Builds the program and opens it in Orivon (ORIVON: a built checkout), then clicks its button. Seen: result.json has
# exit signal SIGSEGV and output.txt "memory access out of bounds". SDK names orivon-sdk.js.
here=$(cd "$(dirname "$0")" && pwd); out=$(mktemp -d); cp "$here/main.c" "$here/meson.build" "$out"; cd "$out" || exit 1
node "${SDK:?}" init --yes > init.log 2>&1; rm -rf node_modules/orivon-sdk; node "$SDK" build > build.log 2>&1 || { tail -5 build.log; exit 1; }
bash "$here/../../../run-one.sh" --project "$out" --script "$here/steps.json" --size 800x600 --out "$out/run"
cat "$out/run/result.json" | grep -A3 '"exit"'; grep -m1 -A3 RuntimeError "$out/run/output.txt"
