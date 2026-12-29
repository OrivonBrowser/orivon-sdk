#!/bin/bash
# gtk-data.sh <libraries' prefix> <out>/share [extra share folder]...: what a GTK program reads beside itself, under
# /orivon/app/share: schemas compiled, the icon themes, the MIME database, fonts and fontconfig's file. librsvg is not
# linked, so Adwaita's symbolic SVG icons are encoded as the .symbolic.png files GTK reads by itself.
set -eu
prefix=${1:?prefix} out=${2:?out}; shift 2
encode=$(command -v gtk4-encode-symbolic-svg || command -v gtk-encode-symbolic-svg) || { echo "gtk-data: no gtk4-encode-symbolic-svg" >&2; exit 1; }
rm -rf "$out"; mkdir -p "$out/glib-2.0/schemas" "$out/icons" "$out/fonts/dejavu" "$out/mime"
for share in "$prefix/share" "$@"; do
  cp "$share"/glib-2.0/schemas/*.xml "$out/glib-2.0/schemas/" 2> /dev/null || true
  [ ! -d "$share/icons/hicolor" ] || { mkdir -p "$out/icons/hicolor"; cp -a "$share/icons/hicolor/." "$out/icons/hicolor/"; }
done
glib-compile-schemas "$out/glib-2.0/schemas"
rm "$out"/glib-2.0/schemas/*.xml
adwaita=$prefix/share/icons/Adwaita
mkdir -p "$out/icons/Adwaita"; cp "$adwaita/index.theme" "$out/icons/Adwaita/"
for svg in "$adwaita"/symbolic/*/*.svg; do
  dir=$out/icons/Adwaita/symbolic/$(basename "$(dirname "$svg")"); mkdir -p "$dir"
  "$encode" "$svg" 16x16 -o "$dir" > /dev/null
done
# The full-colour icons are SVG only: drawn once here, at the size GNOME shows them.
for svg in "$adwaita"/scalable/*/*.svg; do
  [ -f "$svg" ] || continue
  dir=$out/icons/Adwaita/scalable/$(basename "$(dirname "$svg")"); mkdir -p "$dir"
  rsvg-convert -w 128 -h 128 "$svg" -o "$dir/$(basename "${svg%.svg}").png"
done
for theme in "$out"/icons/*; do gtk-update-icon-cache -f -q "$theme"; done
cp -a "$prefix/share/mime/mime.cache" "$prefix/share/mime/globs2" "$prefix/share/mime/aliases" "$prefix/share/mime/subclasses" "$out/mime/" 2> /dev/null || true
cp /usr/share/fonts/truetype/dejavu/DejaVuSans*.ttf /usr/share/fonts/truetype/dejavu/DejaVuSerif*.ttf "$out/fonts/dejavu/"
# fontconfig's cache, without which the first start reads every font.
if [ -x "$prefix/bin/fc-cache" ]; then bash "$(dirname "$0")/../libs/fc-cache.sh" "$out/fonts" "$out/fc-cache" /orivon/app/share/fonts
else echo "gtk-data: no fc-cache in $prefix: the first start reads every font" >&2; fi
cat > "$out/fonts.conf" <<'CONF'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>/orivon/app/share/fonts</dir>
  <cachedir>/orivon/app/share/fc-cache</cachedir>
  <cachedir>/tmp/fontconfig</cachedir>
  <alias><family>sans-serif</family><prefer><family>DejaVu Sans</family></prefer></alias>
  <alias><family>serif</family><prefer><family>DejaVu Serif</family></prefer></alias>
  <alias><family>monospace</family><prefer><family>DejaVu Sans Mono</family></prefer></alias>
  <match target="font"><edit name="antialias" mode="assign"><bool>true</bool></edit><edit name="hinting" mode="assign"><bool>true</bool></edit><edit name="hintstyle" mode="assign"><const>hintslight</const></edit><edit name="rgba" mode="assign"><const>none</const></edit></match>
</fontconfig>
CONF
# libxkbcommon compiles its default keymap from these before the display sends the real one.
mkdir -p "$out/X11" && cp -a "$prefix/share/X11/xkb" "$out/X11/"
du -sh "$out"
