#!/bin/bash
# run.sh build <folder> | linux <folder> <name> [args]: the surface probes, built for this computer and with the kit
# (ORIVON_BUILD=fork), and run under a headless Weston. tests/run/open.mjs and tests/orivon/open.mjs run the .wasm files.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../../.." && pwd); SDK=$ROOT/../../sdk/bin/orivon-sdk.js
cmd=${1:?build or linux}; OUT=$(mkdir -p "${2:?a folder}" && cd "$2" && pwd)
WP=$ROOT/build/protocols/wayland-protocols-1.45
XML="$WP/stable/xdg-shell/xdg-shell.xml $WP/stable/viewporter/viewporter.xml $WP/stable/presentation-time/presentation-time.xml
 $WP/staging/fractional-scale/fractional-scale-v1.xml $WP/staging/single-pixel-buffer/single-pixel-buffer-v1.xml
 $WP/unstable/idle-inhibit/idle-inhibit-unstable-v1.xml $WP/unstable/xdg-output/xdg-output-unstable-v1.xml"
case $cmd in
  build)
    [ -d "$WP" ] || node "$ROOT/scripts/protocols.mjs" > /dev/null
    codes=
    for x in $XML; do n=$(basename "$x" .xml); wayland-scanner client-header "$x" "$OUT/$n-client-protocol.h"; wayland-scanner private-code "$x" "$OUT/$n-protocol.c"; codes="$codes $OUT/$n-protocol.c"; done
    for src in "$HERE"/*.c; do
      n=$(basename "$src" .c)
      # shellcheck disable=SC2046,SC2086
      cc -O1 -Wall -Wno-unused -I"$OUT" -I"$HERE" "$src" $codes -o "$OUT/$n" $(pkg-config --cflags --libs wayland-client)
      (eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"
       # shellcheck disable=SC2046,SC2086
       timeout 600 orivon-cc -O1 -Wall -Wno-unused -I"$OUT" -I"$HERE" "$src" $codes -o "$OUT/$n.wasm" $(orivon-pkg-config --static --cflags --libs wayland-client))
      echo "built $n"
    done ;;
  linux)
    name=${3:?a probe}; shift 3
    rt=$(mktemp -d); export XDG_RUNTIME_DIR=$rt; chmod 700 "$rt"
    weston --backend=headless --renderer="${RENDERER:-pixman}" --socket=probe --idle-time=0 --width="${W_:-800}" --height="${H_:-600}" ${SCALE:+--scale=$SCALE} --debug --config="$HERE/weston.ini" > "$rt/weston.log" 2>&1 &
    w=$!; for _ in $(seq 50); do [ -S "$rt/probe" ] && break; sleep 0.1; done
    status=0
    if [ -n "${SHOT:-}" ]; then
      WAYLAND_DISPLAY=probe timeout -k 5 "${LIMIT:-60}" "$OUT/$name" "$@" > "$rt/out.txt" &
      p=$!; for _ in $(seq 100); do grep -q "^ready" "$rt/out.txt" && break; sleep 0.1; done; sleep 0.5
      (cd "$rt" && WAYLAND_DISPLAY=probe timeout 20 weston-screenshooter > /dev/null 2>&1) && cp "$rt"/wayland-screenshot-*.png "$SHOT"
      kill $p 2> /dev/null; wait $p 2> /dev/null || true; cat "$rt/out.txt"
    else WAYLAND_DISPLAY=probe timeout -k 5 "${LIMIT:-60}" "$OUT/$name" "$@" || status=$?
    fi
    kill $w 2> /dev/null; wait $w 2> /dev/null || true; rm -rf "$rt"; exit $status ;;
  *) echo "build or linux" >&2; exit 64 ;;
esac
