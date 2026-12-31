#!/bin/bash
# gtk-data.sh <prefix of the built libraries> <out folder>: what a GTK program reads at its start and no page has: a keyboard
# layout for the keymap GTK makes before the display sends its own, the compiled settings schemas, the icon theme with its
# icons drawn as PNG (the files are read by every GTK program without an SVG reader's help), GTK 3's dark theme by name, its default key theme, and the list of file types. The folder is what a plugin serves as
# /orivon/app/gtk. Needs this machine's glib-compile-schemas, gtk-update-icon-cache, gtk4-encode-symbolic-svg (or GTK 3's), rsvg-convert
# and xkbcli.
set -eu
prefix=${1:?the prefix of the built libraries}; out=${2:?the out folder}
rm -rf "$out"; mkdir -p "$out/share/glib-2.0/schemas" "$out/share/icons" "$out/xkb"

# The keymap of the us layout, one file a section: libxkbcommon asks for nothing else.
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
xkbcli compile-keymap --layout us > "$work/keymap"
part () { # part <section> <file> <name>
  mkdir -p "$(dirname "$out/xkb/$2")"
  awk -v want="xkb_$1" -v name="$3" '$1 == want { on = 1; print "default " want " \"" name "\" {"; next } on { print } on && /^};$/ { exit }' "$work/keymap" > "$out/xkb/$2"
}
part keycodes keycodes/evdev evdev
part types types/complete complete
part compatibility compat/complete complete
part symbols symbols/pc basic
mkdir -p "$out/xkb/rules"
printf '! model = keycodes\n  * = evdev\n\n! model = types\n  * = complete\n\n! model = compat\n  * = complete\n\n! model layout = symbols\n  * * = pc\n' > "$out/xkb/rules/evdev"

# Every schema installed, and those of this machine's GTK where the prefix holds none of them.
cp "$prefix"/share/glib-2.0/schemas/*.gschema.xml "$out/share/glib-2.0/schemas/" 2> /dev/null || true
ls "$out"/share/glib-2.0/schemas/org.gtk.Settings.* > /dev/null 2>&1 || cp /usr/share/glib-2.0/schemas/org.gtk.*.gschema.xml "$out/share/glib-2.0/schemas/"
ls "$prefix"/share/glib-2.0/schemas/*.enums.xml > /dev/null 2>&1 && cp "$prefix"/share/glib-2.0/schemas/*.enums.xml "$out/share/glib-2.0/schemas/"
# The XML stays beside the compiled file: GLib reads a key's summary and description from it alone.
glib-compile-schemas "$out/share/glib-2.0/schemas"

icons=$prefix/share/icons
[ -d "$icons/Adwaita/symbolic" ] || icons=/usr/share/icons
mkdir -p "$out/share/icons/hicolor" "$out/share/icons/Adwaita/16x16"
cp "$icons/hicolor/index.theme" "$out/share/icons/hicolor/"
# The full-colour icons the theme draws as PNG (files, folders, devices): GTK asks for them by name.
cp -a "$icons"/Adwaita/16x16/. "$out/share/icons/Adwaita/16x16/"
encode=$(command -v gtk4-encode-symbolic-svg || command -v gtk-encode-symbolic-svg)
for f in "$icons"/Adwaita/symbolic/*/*.svg "$icons"/Adwaita/symbolic-up-to-32/*/*.svg; do
  [ -f "$f" ] || continue
  context=$(basename "$(dirname "$f")"); mkdir -p "$out/share/icons/Adwaita/16x16/$context"
  "$encode" -o "$out/share/icons/Adwaita/16x16/$context" "$f" 16x16 > /dev/null
done
# GTK 3 draws a bullet (in password entries) from an SVG of its own: a disc under its name is here as PNG.
printf '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="4" fill="#222222"/></svg>' > "$work/bullet-symbolic.svg"
mkdir -p "$out/share/icons/Adwaita/16x16/actions"
"$encode" -o "$out/share/icons/Adwaita/16x16/actions" "$work/bullet-symbolic.svg" 16x16 > /dev/null
# The full-colour icons of Adwaita 47 are SVG only, and PNG costs less than reading them: drawn once here.
for f in "$icons"/Adwaita/scalable/*/*.svg; do
  [ -f "$f" ] || continue
  dir=$out/share/icons/Adwaita/scalable/$(basename "$(dirname "$f")"); mkdir -p "$dir"
  rsvg-convert -w 128 -h 128 "$f" -o "$dir/$(basename "${f%.svg}").png"
done
{
  printf '[Icon Theme]\nName=Adwaita\nInherits=hicolor\nDirectories='
  (cd "$out/share/icons/Adwaita" && ls -d 16x16/* scalable/* 2> /dev/null | tr '\n' ',')
  printf '\n'
  for d in "$out"/share/icons/Adwaita/16x16/*; do printf '\n[16x16/%s]\nSize=16\nType=Scalable\nMinSize=8\nMaxSize=512\n' "$(basename "$d")"; done
  for d in "$out"/share/icons/Adwaita/scalable/*; do [ ! -d "$d" ] || printf '\n[scalable/%s]\nSize=128\nType=Scalable\nMinSize=17\nMaxSize=512\n' "$(basename "$d")"; done
} > "$out/share/icons/Adwaita/index.theme"
gtk-update-icon-cache -f -q "$out/share/icons/Adwaita"

# GTK 3 is told the theme Adwaita-dark when the person's appearance is dark, and has the dark sheet built in under
# Adwaita alone: the name Linux's desktops install it by.
mkdir -p "$out/share/themes/Adwaita-dark/gtk-3.0"
echo '@import url("resource:///org/gtk/libgtk/theme/Adwaita/gtk-contained-dark.css");' > "$out/share/themes/Adwaita-dark/gtk-3.0/gtk.css"

# The key theme GTK 3 is told by default. Where its file is missing GTK loads the whole of Adwaita in its place, a second time
# and over the theme in use.
mkdir -p "$out/share/themes/Default/gtk-3.0"
echo '/* Empty: the default keys are in the code. */' > "$out/share/themes/Default/gtk-3.0/gtk-keys.css"

[ ! -f "$prefix/share/mime/mime.cache" ] || { mkdir -p "$out/share/mime"; cp "$prefix/share/mime/mime.cache" "$out/share/mime/"; }
echo "gtk data: $(find "$out" -type f | wc -l) files, $(du -sh "$out" | cut -f1)"
