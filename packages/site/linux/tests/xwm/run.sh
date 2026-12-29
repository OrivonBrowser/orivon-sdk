#!/bin/bash
# run.sh: the window manager's test against Xwayland on this computer (weston, x11-apps, xterm, xclip), in the C library's
# sandbox. ESBUILD names esbuild.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dir=${WORK:-$(mktemp -d)}
mkdir -p "$dir/xdg"; chmod 755 "$dir"; chmod 700 "$dir/xdg"
"${ESBUILD:-npx esbuild}" "$here/linux.ts" --bundle --platform=node --format=esm --outfile="$dir/linux.mjs" --log-level=warning
cc -O1 -o "$dir/xsession" "$here/../../libs/xwayland/xsession.c"
rm -f /tmp/.X77-lock /tmp/.X11-unix/X77
[ "$(id -u)" != 0 ] || chown -R orv "$dir"
TEST_ENV="XDG_RUNTIME_DIR=$dir/xdg XSESSION=$dir/xsession ${TEST_ENV:-}" bash "${BW_ROOT:?the C library}/libc/test.sh" --run "$dir" timeout -k 5 120 "$(command -v node)" "$dir/linux.mjs"
