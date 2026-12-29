#!/bin/bash
# host.sh <folder of programs> : runs host/bus.host.ts in a checkout of orivon-shim (SHIM) that serves socket paths.
# The programs are D-Bus's tools and host/fds.c, built with Orivon's C library (dbus-send, dbus-test-tool, fds).
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../.." && pwd); : "${SHIM:?SHIM names a checkout of orivon-shim}"
file=$SHIM/src/shim/wasix/tests/zz-session-bus.test.ts; trap 'rm -f "$file"' EXIT
sed "s|'UI/|'$ui/|" "$here/host/bus.host.ts.in" > "$file"
cd "$SHIM" && PROGRAMS=${1:?programs} timeout -k 5 300 node_modules/.bin/vitest run "src/shim/wasix/tests/zz-session-bus"
