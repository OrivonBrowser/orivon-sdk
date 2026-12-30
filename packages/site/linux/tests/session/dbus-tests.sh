#!/bin/bash
# D-Bus's own tests of a bus (Ubuntu's package dbus-tests), against this one and against dbus-daemon.
# dbus-tests.sh [bus|daemon]. Node cannot ask a socket who is at its other end, so the two tests that compare process
# ids with the test's own are left out on the bus served by Node.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../.." && pwd); tmp=$(mktemp -d); pid=; trap 'kill $pid 2>/dev/null; rm -rf "$tmp"' EXIT
T=/usr/lib/dbus-1.0/installed-tests/dbus
# /properties/features and get-all fail against dbus-daemon itself here: they ask for systemd activation.
# /properties/interfaces asks a bus for the Stats debugging interface, which this one does not have.
skip=(-s /properties/features -s /properties/get-all)
if [ "${1:-bus}" = bus ]; then
  "$ui/../../../node_modules/.bin/esbuild" "$here/serve.ts" --bundle --platform=node --format=esm --outfile="$tmp/serve.mjs" --log-level=warning
  timeout -k 5 600 node "$tmp/serve.mjs" "$tmp/bus" > "$tmp/serve.out" 2>&1 & pid=$!
  skip+=(-s /creds -s /processid -s /properties/interfaces)
else
  timeout -k 5 600 dbus-daemon --session --nofork --address="unix:path=$tmp/bus" > "$tmp/serve.out" 2>&1 & pid=$!
fi
for _ in $(seq 100); do [ -S "$tmp/bus" ] && break; sleep 0.1; done
for name in test-dbus-daemon test-monitor; do
  echo "== $name"; args=(); [ $name != test-dbus-daemon ] || args=("${skip[@]}")
  DBUS_TEST_DAEMON_ADDRESS="unix:path=$tmp/bus" timeout -k 5 120 $T/$name -k --tap "${args[@]}" > "$tmp/out" 2>&1 || true
  grep -E "^(ok|not ok|1\.\.|Bail)" "$tmp/out" || tail -20 "$tmp/out"
  # Every test of the plan has to say ok: a bus that serves nothing is a failure, not an empty list.
  [ "$(grep -c '^ok' "$tmp/out")" = "$(sed -n 's/^1\.\.//p' "$tmp/out")" ] || bad=1
done
tail -n +2 "$tmp/serve.out" | head -20
exit ${bad:-0}
