#!/bin/sh
# run.sh <out> [rounds]: how long a shell takes to say its first word in a tab of Orivon, on a pseudo terminal and through
# a pipe, beside the same on this computer. ENV: SDK, ORIVON (a built checkout), ORIVON_LINUX_CACHE. Unseen: under xvfb-run.
set -eu
: "${SDK:?the path of orivon-sdk.js}" "${1:?usage: run.sh <out> [rounds]}"
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
out=$(cd "$1" && pwd)
rounds=${2:-1000}
cc -O2 -Wall -o "$out/prompt" "$here/prompt.c" -lutil
env=$(ORIVON_BUILD=fork node "$SDK" linux env)
eval "$env"
orivon-cc -O2 -o "$out/prompt.wasm" "$here/prompt.c" -lutil
echo '[{ "type": "expect", "text": " prompt: ", "limit": 900000 }]' > "$out/steps.json"
status=0
for way in terminal pipe; do
  echo "== $way, this computer"
  "$out/prompt" "$rounds" "$way" || status=1
  echo "== $way, a tab of Orivon"
  node "$here/../../orivon/open.mjs" "$out/prompt.wasm" "$rounds" "$way" --timeout 900 --script "$out/steps.json" --out "$out/$way" || status=1
done
exit "$status"
