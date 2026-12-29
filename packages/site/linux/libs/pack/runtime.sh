#!/bin/bash
# runtime.sh <out>: orivon-linux-runtime.tar.xz and orivon-linux-runtime-x11.tar.xz (x11/), the files a site or a build is given that are too large for npm: fonts with
# their fontconfig cache, the data GTK programs read, the keyboard and Compose tables, the X server with what it starts from,
# the shader translator, and every licence text. Run after base, gtk3, gtk4 and x11 were built into $W/deps/fork (build.sh
# runtime). Takes this computer's DejaVu fonts, xkb-data, libx11-data and cargo.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../.." && pwd)
out=${1:?runtime.sh <out>}; mkdir -p "$out"; out=$(cd "$out" && pwd)
: "${W:?the work folder}" "${BW_ROOT:?the C library}"
deps=$W/deps/fork
fail () { echo "runtime.sh: $*" >&2; exit 1; }
[ -x "$deps/bin/fc-cache" ] || fail "there is no $deps/bin/fc-cache: build base first"
[ -f "$deps/bin/Xwayland" ] || fail "there is no X server: build x11 first"
tree=$W/build/runtime; rm -rf "$tree"; mkdir -p "$tree"/{fonts,xkb,locale,licenses}

# Fonts, their settings and fontconfig's cache of them, made by the wasm fc-cache (the word size the programs read).
place=/usr/share/fonts/truetype/dejavu
for name in $(cd "$ui" && node --input-type=module -e "import { FONTS } from './serve/files.js'; console.log(FONTS.join(' '))"); do
  [ -f "$place/$name" ] || fail "there is no $place/$name: install fonts-dejavu-core and fonts-dejavu-extra"
  cp "$place/$name" "$tree/fonts/$name"
done
(cd "$ui" && node --input-type=module -e "import { CONFIG } from './serve/files.js'; process.stdout.write(CONFIG)") > "$tree/fonts/fonts.conf"
cp "$ui/LICENSE.dejavu.txt" "$tree/fonts/LICENSE.dejavu.txt"
ORIVON_DEPS=$W/deps KIND=fork bash "$ui/libs/fc-cache.sh" "$tree/fonts" "$W/build/runtime-cache"
ls "$W"/build/runtime-cache/*.cache-* > /dev/null || fail "fc-cache made no cache"
mkdir -p "$tree/fonts/cache"; cp "$W"/build/runtime-cache/* "$tree/fonts/cache/"
# The host run can also see this computer's own fonts; a cache of those is no part of the archive.
grep -laF /usr/share/fonts/truetype/dejavu "$tree"/fonts/cache/*.cache-* | xargs -r rm -f

bash "$ui/libs/gtk-data.sh" "$deps" "$tree/gtk"

# The keyboard data libxkbcommon reads for GTK programs, and its Compose tables.
keyboard=/usr/share/X11/xkb
[ -f "$keyboard/rules/evdev" ] || fail "there is no $keyboard: install xkb-data"
for part in compat keycodes rules symbols types; do cp -rL "$keyboard/$part" "$tree/xkb/$part"; done
cp /usr/share/doc/xkb-data/copyright "$tree/xkb/LICENSE.xkeyboard-config.txt"
for name in $(cd "$ui" && node --input-type=module -e "import { COMPOSE_FILES } from './serve/files.js'; console.log(COMPOSE_FILES.join(' '))"); do
  mkdir -p "$tree/locale/$(dirname "$name")"
  cp -L "/usr/share/X11/locale/$name" "$tree/locale/$name" || fail "there is no /usr/share/X11/locale/$name: install libx11-data"
done

ORIVON_DEPS=$W/deps bash "$ui/libs/x11-runtime.sh" "$tree/x11"
sh "$ui/gpu/vk/naga/build.sh" "$tree/naga.wasm"

node "$here/runtime-licences.mjs" "$tree" "$W/build/dl"

# The X server is most of the weight and only a program that speaks X11 is given it: an archive of its own.
xtree=$W/build/runtime-x11; rm -rf "$xtree"; mkdir -p "$xtree/licenses"
mv "$tree/x11" "$xtree/x11"; mv "$tree/licenses/x11" "$xtree/licenses/x11"; cp "$tree/licenses/COMPONENTS.md" "$xtree/licenses/"

# The same files make the same archive: sorted, at one time, owned by nobody.
pack () { # pack <tree> <archive>
  chmod -R u+rwX,go=rX "$1"
  tar -C "$1" --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -I 'xz -T2 -6' -cf "$out/$2" .
  (cd "$out" && touch SHA256SUMS && flock .sums sh -c "sed -i '/  $2\$/d' SHA256SUMS; sha256sum $2 >> SHA256SUMS; sort -k2 -o SHA256SUMS SHA256SUMS")
  echo "$2: $(du -k "$out/$2" | cut -f1) KiB"
}
pack "$tree" orivon-linux-runtime.tar.xz
pack "$xtree" orivon-linux-runtime-x11.tar.xz
