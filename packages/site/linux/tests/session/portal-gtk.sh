#!/bin/bash
# A GTK 3 program of this computer against the bus and its portal, under weston: it must find the person's font, get
# the file "chosen" for it, save into the place "chosen", and have its address, notification and inhibit taken.
# Needs libgtk-3-dev and weston.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../.." && pwd); tmp=$(mktemp -d); trap 'kill ${bus:-} ${weston:-} 2>/dev/null || true; rm -rf "$tmp"' EXIT
"$ui/../../../node_modules/.bin/esbuild" "$here/serve-portal.ts" --bundle --platform=node --format=esm --outfile="$tmp/serve.mjs" --log-level=warning
cc -O1 -o "$tmp/dialogs" "$here/native/dialogs.c" $(pkg-config --cflags --libs gtk+-3.0)
mkdir -p "$tmp/run" "$tmp/home"; chmod 700 "$tmp/run"; printf 'the chosen text' > "$tmp/chosen.txt"
export XDG_RUNTIME_DIR="$tmp/run" HOME="$tmp/home"
timeout -k 5 60 weston --backend=headless --socket=wayland-test > "$tmp/weston.log" 2>&1 & weston=$!
timeout -k 5 60 node "$tmp/serve.mjs" "$tmp/bus" "$tmp" > "$tmp/host.log" 2>&1 & bus=$!
for _ in $(seq 100); do [ -S "$tmp/bus" ] && [ -S "$tmp/run/wayland-test" ] && break; sleep 0.1; done
env DBUS_SESSION_BUS_ADDRESS="unix:path=$tmp/bus" WAYLAND_DISPLAY=wayland-test GDK_BACKEND=wayland GSETTINGS_BACKEND=keyfile NO_AT_BRIDGE=1 \
  GTK_USE_PORTAL=1 GIO_USE_PORTALS=1 GTK_A11Y=none timeout -k 5 30 "$tmp/dialogs" > "$tmp/program.log" 2>&1 || echo "program ended with $?"
cat "$tmp/program.log"; echo "--- asked of the browser"; cat "$tmp/host.log"
[ -f "$tmp/saved.txt" ] && echo "saved: $(cat "$tmp/saved.txt")"
check () { grep -qF -- "$2" "$tmp/$1" || { echo "FAIL: $1 lacks: $2"; exit 1; }; }
check program.log "font Noto Test 13"; check program.log "read the chosen text"; check program.log "wrote 1"; check program.log "uri 1"; check program.log "inhibit 1"
check host.log 'openUri "https://example.com/page"'; check host.log '"title":"Done"'; check host.log "keepAwake true"; check host.log '"name":"new.txt"'
grep -q "written by the program" "$tmp/saved.txt" || { echo "FAIL: nothing saved"; exit 1; }
echo PASS
