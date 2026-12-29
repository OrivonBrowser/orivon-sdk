#!/bin/sh
# run-wasm.sh <run-wasm options> program.wasm [args]: bundles run-wasm.ts with the shim's program host and runs it.
# SHIM names a checkout of the program host that serves sockets (spawn's inPage.sockets); UI is this repository.
here=$(cd "$(dirname "$0")" && pwd); UI=${UI:-$here/../..}; : "${SHIM:?SHIM names a checkout of the program host}"
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
(cd "$SHIM" && node -e '
const esbuild = require("esbuild")
esbuild.build({ entryPoints: [process.argv[1]], bundle: true, platform: "node", format: "esm", target: "es2022", outfile: process.argv[2],
  logLevel: "error", alias: { "@shim": process.argv[3] + "/src/shim" }, nodePaths: [process.argv[3] + "/node_modules"], external: ["esbuild"],
  banner: { js: "import { createRequire } from \"node:module\"; const require = createRequire(import.meta.url);" } }).catch(() => process.exit(1))
' "$here/run-wasm.ts" "$out/run-wasm.mjs" "$SHIM") || exit 1
ln -s "$SHIM/node_modules" "$out/node_modules"
ORIVON_WASIX_PACKAGED="$SHIM/src/shim/wasix/programs" node --experimental-wasm-exnref "$out/run-wasm.mjs" "$@"
