#!/bin/sh
# run.sh <folder>: builds services.c and this folder's page into a project there. ENV: SDK (orivon-sdk.js),
# ORIVON_LINUX_CACHE with base and sdl3 (for libpulse). Open <folder>/dist in Orivon; the console says ok or not ok.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$1"
cp "$here/index.html" "$here/page.js" "$1/"
# The page imports orivon-sdk/linux, which the checkout's own packages answer.
ln -sfn "$(cd "$(dirname "$SDK")/../../.." && pwd)/node_modules" "$1/node_modules"
env=$(ORIVON_BUILD=fork node "$SDK" linux env)
eval "$env"
orivon-cc "$here/services.c" -o "$1/services.wasm" $(node "$SDK" linux pkg-config --cflags --libs dbus-1 libpulse-simple)
echo '{"linux":{"program":"services.wasm"}}' > "$1/orivon.json"
echo '{"name":"options","version":"1.0.0"}' > "$1/package.json"
cd "$1" && node "$SDK" build
