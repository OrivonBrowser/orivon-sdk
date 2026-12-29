#!/bin/sh
# tab.sh <program.wasm> <prefix of the built libraries> <out folder> [open.mjs options]: a GTK program in the display's page
# in headless Chromium (tests/run/open.mjs), with the data of its libraries as the files of the program. Needs SHIM.
program=${1:?program}; prefix=${2:?prefix}; out=${3:?out}; shift 3
here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
sh "$here/guest-root.sh" "$prefix" "$work/root" || exit 1
files=$work/files; mkdir -p "$files/fonts"
cp -a "$work/root/usr/share" "$files/share"; rm -rf "$files/share/fonts"
cp /usr/share/fonts/truetype/dejavu/*.ttf "$files/fonts/"
printf '<?xml version="1.0"?>\n<fontconfig><dir>/orivon/app/fonts</dir><cachedir>/tmp/fontconfig</cachedir></fontconfig>\n' > "$files/fonts.conf"
# A GTK start takes some seconds; widgets that move never leave a still picture, so the picture is taken after a while.
printf '[{"type":"sleep","ms":10000},{"type":"sleep","ms":10000},{"type":"sleep","ms":8000},{"type":"shot","name":"first"}]' > "$work/steps.json"
node "$here/../run/open.mjs" "$program" --files "$files" --size 1024x768 --env XDG_DATA_DIRS=/orivon/app/share \
  --env FONTCONFIG_FILE=/orivon/app/fonts.conf --env XKB_CONFIG_ROOT=/orivon/app/share/X11/xkb --env HOME=/tmp \
  --env GSETTINGS_BACKEND=memory --env LANG=C.UTF-8 --script "$work/steps.json" --timeout 220 --out "$out" "$@" || exit 1
node "$here/../run/verdict.mjs" "$out"
