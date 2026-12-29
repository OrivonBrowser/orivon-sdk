#!/bin/bash
# run.sh: Weston's clients against Weston and against this server, then the comparison. Needs weston
# installed, $W/b (the sandbox of libc/test.sh) and esbuild.
set -eu
# weston-editor is left out: it needs zwp_text_input_manager_v1, which only Weston has.
here=$(cd "$(dirname "$0")" && pwd); root=$here/../..; out=${OUT:-/tmp/wire-clients}
rm -rf "$out"; mkdir -p "$out"; chmod 777 "$out"
"$root/node_modules/.bin/esbuild" "$here/host.ts" --bundle --platform=node --format=esm --outfile="$out/host.mjs" --log-level=warning
cp "$here/bridge.py" "$here/clients.sh" "$here/script.json" "$out/"; chmod -R a+rwX "$out"
clients=("$@")
[ ${#clients[@]} -gt 0 ] || clients=(weston-simple-shm weston-simple-damage weston-simple-touch weston-subsurfaces weston-scaler weston-transformed \
  weston-presentation-shm weston-resizor weston-stacking weston-fullscreen weston-clickdot weston-cliptest weston-eventdemo weston-flower weston-smoke weston-dnd weston-terminal)
node=$(command -v node)
TEST_ENV="NODE=$node" SHIM=${SHIM:?} timeout -k 5 600 bash "${CLIB:?the C library checkout}/libc/test.sh" --run "$out" bash "$out/clients.sh" "$out" 3 "${clients[@]}"
node "$here/compare.mjs" "$out"
