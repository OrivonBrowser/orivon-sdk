#!/bin/sh
# splash.sh <gimp-splash.png>: removes the file unless it is a PNG of the size GIMP's build exports, 1920x1080.
set -eu
file=${1:?the splash picture}
[ -f "$file" ] || exit 0
size=$(od -An -tx1 -j16 -N8 "$file" | tr -d ' \n')
[ "$size" = 0000078000000438 ] || { echo "gimp: no splash picture: $file is not the release's" >&2; rm "$file"; }
