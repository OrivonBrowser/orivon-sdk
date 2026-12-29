#!/bin/bash
# dnd.sh: the window manager's XDND test against GTK 3 on Xvfb (libgtk-3-dev), in the C library's sandbox. ESBUILD names esbuild.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir=${WORK:-$(mktemp -d)}
chmod 755 "$dir"
"${ESBUILD:-npx esbuild}" "$here/dnd.ts" --bundle --platform=node --format=esm --outfile="$dir/dnd.mjs" --log-level=warning
cc -O1 -w -o "$dir/drop-target" "$here/drop-target.c" $(pkg-config --cflags --libs gtk+-3.0)
rm -f /tmp/.X78-lock /tmp/.X11-unix/X78
[ "$(id -u)" != 0 ] || chown -R orv "$dir"
TEST_ENV="TARGET=$dir/drop-target NO_AT_BRIDGE=1 ${TEST_ENV:-}" bash "${BW_ROOT:?the C library}/libc/test.sh" --run "$dir" timeout -k 5 60 "$(command -v node)" "$dir/dnd.mjs"
