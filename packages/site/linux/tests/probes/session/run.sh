#!/bin/bash
# run.sh [name...]: builds the probes with the released kit and sets, runs each in Orivon, and prints one line a check.
# Needs a shell of the kit's (ORIVON_LINUX_CACHE, ORIVON a built browser).
# With LINUX=1 the same sources are built for this computer and run against dbus-daemon, the judge of the bus's own.
set -eu
here=$(cd "$(dirname "$0")" && pwd); linux=$(cd "$here/../../.." && pwd); sdk=$linux/../../sdk/bin/orivon-sdk.js
out=${OUT:-$(mktemp -d)}; mkdir -p "$out"; names=${*:-bus match wire raw names portal uri gdbus two many refuse}
for n in $names; do
  if [ "${LINUX:-0}" = 1 ]; then
    case $n in names|portal|uri|introspect|gdbus|refuse) continue ;; esac
    cc -O1 "$here/$n.c" -o "$out/$n" $(pkg-config --cflags --libs dbus-1)
    echo "== $n"; timeout -k 5 120 dbus-run-session -- "$out/$n" 2>/dev/null || true
    continue
  fi
  (
    eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"; export PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR
    case $n in gdbus|trash|refuse) lib=gio-2.0 ;; *) lib=dbus-1 ;; esac
    orivon-cc -O1 "$here/$n.c" -o "$out/$n.wasm" $(orivon-pkg-config --static --cflags --libs $lib)
  )
  steps=$here/$n.json
  [ -f "$steps" ] || { steps=$out/ended.json; echo '[{"type":"ended","limit":19000}]' > "$steps"; }
  echo "== $n"
  bash "$here/../run-one.sh" "$out/$n.wasm" --script "$steps" --out "$out/$n-run" --timeout 170 --capabilities '{"fs":{}}' > "$out/$n.log" 2>&1 || true
  cat "$out/$n-run/output.txt"
done
echo "pictures and logs: $out"
