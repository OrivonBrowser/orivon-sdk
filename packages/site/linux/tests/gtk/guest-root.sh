#!/bin/sh
# guest-root.sh <prefix of the built libraries> <folder>: what a GTK program finds as `/` in a test: the data of the
# libraries (schemas compiled, icons, keyboard layouts, font configuration) and this computer's DejaVu fonts, as a site serves them.
prefix=${1:?prefix}; root=${2:?folder}
mkdir -p "$root/usr/share/fonts" "$root/etc" "$root/run/user/1000" "$root/var/cache/fontconfig" "$root/tmp" "$root/home" || exit 1
for part in glib-2.0 icons X11 mime fontconfig; do
  [ ! -d "$prefix/share/$part" ] || cp -a "$prefix/share/$part" "$root/usr/share/"
done
cp -a "$prefix/etc/fonts" "$root/etc/"
cp -a /usr/share/fonts/truetype/dejavu "$root/usr/share/fonts/"
# The schemas of every library installed, compiled where the program reads them.
[ ! -d "$root/usr/share/glib-2.0/schemas" ] || glib-compile-schemas "$root/usr/share/glib-2.0/schemas"
# GTK reads an icon theme folder by folder without its cache, which is the slowest part of a first start.
for theme in "$root"/usr/share/icons/*; do [ ! -d "$theme" ] || gtk-update-icon-cache -f -q "$theme"; done
