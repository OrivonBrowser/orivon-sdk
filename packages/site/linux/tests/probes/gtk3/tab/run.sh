#!/bin/bash
# run.sh [folder]: builds GTK 3 programs (a child window, drag and drop, keys, a GtkGLArea) and runs them in Orivon. Needs ORIVON, ORIVON_LINUX_CACHE, SDK (the
# orivon-sdk command). GTK programs link a long while.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); L=$HERE/../../../..; B=${1:-/tmp/linux-probes}; mkdir -p "$B"
export ORIVON_BUILD=fork; eval "$(node "$SDK" linux env)"
mkdir -p "$B/shim"; printf '#!/bin/sh\nexec orivon-cc "$@"\n' > "$B/shim/wasixcc"; printf '#!/bin/sh\nexec orivon-ar "$@"\n' > "$B/shim/llvm-ar"; chmod +x "$B/shim/"*
PATH=$B/shim:$PATH WAYLAND_INCLUDE=$ORIVON_PREFIX/include bash "$L/gpu/gl/build.sh" fork "$B/deps"
XML=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header $XML "$B/xdg-shell-client-protocol.h"; wayland-scanner private-code $XML "$B/xdg.c"
for c in "$L/tests/run/clients/input" "$HERE/child-first"; do
  orivon-cc -O2 -I"$B" -I"$L/tests/run/clients" "$c.c" "$B/xdg.c" -o "$B/$(basename "$c").wasm" $(orivon-pkg-config --static --cflags --libs wayland-client)
done
for c in "$HERE/../interact" "$HERE/glarea-draw"; do
  orivon-cc -O2 "$c.c" -o "$B/$(basename "$c").wasm" -L"$B/deps/lib" $(orivon-pkg-config --static --cflags --libs gtk+-3.0)
done
run () { name=$1; shift; OTIME=300 bash "$HERE/../../run-one.sh" "$B/$name.wasm" "$@" --size 800x600 --out "$B/out-$name" > "$B/$name.log" 2>&1 || true; }
step () { printf '%s' "$2" > "$B/$1.json"; }
said () { grep -q "$3" "$B/out-$2/output.txt" 2> /dev/null && echo "ok $1" || echo "not ok $1 the program did not say $3"; }
step child-first '[{"type":"expect","text":"ok child-first drawn","limit":60000},{"type":"sleep","ms":2000},{"type":"shot","name":"d"}]'
step input '[{"type":"expect","text":"keymap","limit":60000},{"type":"sleep","ms":1500},{"type":"hide"},{"type":"sleep","ms":1500},{"type":"show"},{"type":"sleep","ms":1000}]'
step glarea-draw '[{"type":"expect","text":"glarea-draw","limit":60000},{"type":"sleep","ms":2000},{"type":"shot","name":"d"}]'
run child-first --script "$B/child-first.json"; echo "look dialog-above $B/out-child-first/d.png: green above red"
run input --script "$B/input.json"; said tab-hidden-unfocus input '^unfocus'
run interact --script "$HERE/drag-flick.steps.json"; said drag-flick interact 'drop dragged'
run glarea-draw --env GDK_GL=gles --script "$B/glarea-draw.json"; said glarea-gles-draw glarea-draw 'ok glarea-draw'
echo "look glarea-gles-colour $B/out-glarea-draw/d.png: the triangle is red on Linux, blue is the fault"
