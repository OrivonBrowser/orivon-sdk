#!/bin/sh
# Builds a small program with the kit and runs the probes of the command line. ENV: SDK, ORIVON_LINUX_CACHE, TMPDIR.
set -eu
: "${SDK:?the path of orivon-sdk.js}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
here=$(cd "$(dirname "$0")" && pwd)
printf '#include <stdio.h>\nint main(void){puts("hi");return 0;}\n' > "$work/a.c"
env=$(ORIVON_BUILD=fork node "$SDK" linux env)
eval "$env"
orivon-cc "$work/a.c" -o "$work/a.wasm"
WORK="$work/cases" PROGRAM="$work/a.wasm" SDK="$SDK" node "$here/settings.mjs"
sh "$here/pch.sh" "$work/pch"
