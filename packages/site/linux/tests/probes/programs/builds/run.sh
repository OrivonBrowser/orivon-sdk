#!/bin/bash
# The probes of the programs' builds: each line is "ok <claim>" or "not ok <claim> <what was seen>". SDK names orivon-sdk.
set -u
here=$(cd "$(dirname "$0")" && pwd); SDK=${SDK:?the path of orivon-sdk.js}; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
check () { # check <claim> <folder to copy> <command...>
  local claim=$1 src=$2; shift 2; cp -r "$here/$src" "$out/$claim"
  if (cd "$out/$claim" && "$@" > log 2>&1); then echo "ok $claim"; else echo "not ok $claim $(grep -m1 -E 'Error|error|problem' "$out/$claim/log" | cut -c1-200)"; fi
}
check qt-linguist-tools linguist node "$SDK" build
check cmake-builds-static static-libs node "$SDK" build
