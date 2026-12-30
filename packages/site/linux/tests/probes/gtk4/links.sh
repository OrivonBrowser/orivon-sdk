#!/bin/bash
# links.sh: the smallest GTK 4 program links with the gtk4 set and the gl libraries, with no name defined twice (GTK
# carries a copy of libwayland-cursor, and libEGL holds the real one). Needs `orivon-sdk linux libs add gl gtk4`.
set -e
eval "$(ORIVON_BUILD=fork node "${SDK:?SDK names bin/orivon-sdk.js}" linux env)"
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
printf '#include <gtk/gtk.h>\nint main (void) { gtk_init (); return 0; }\n' > "$d/links.c"
if orivon-cc "$d/links.c" -o "$d/links.wasm" $(orivon-pkg-config --static --cflags --libs gtk4) > "$d/log" 2>&1; then echo "ok build:gtk4-links"
else echo "not ok build:gtk4-links $(grep -m1 -E 'duplicate|error' "$d/log")"; fi
