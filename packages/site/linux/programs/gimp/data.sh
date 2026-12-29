#!/bin/bash
# data.sh <out> <Linux prefix> <programs folder>: what a site of GIMP ships. GIMP finds it through GIMP3_DATADIR,
# GIMP3_SYSCONFDIR and GIMP3_PLUGINDIR (env.sh). The data is the Linux build's (the same source); the toolkit's schemas, icons
# and fonts are gtk-data.sh's; each file plug-in is the one program of gimp/plugins.c, at its own path.
set -eu
out=${1:?out} linux=${2:?linux prefix} programs=${3:?programs folder}
here=$(cd "$(dirname "$0")" && pwd)
rm -rf "$out"; mkdir -p "$out"
bash "$here/../gtk-data.sh" "$W/deps/fork" "$out/share"
mkdir -p "$out/share/gimp" "$out/etc/gimp" "$out/share/mypaint-data/1.0"
cp -a "$linux/share/gimp/3.0" "$out/share/gimp/3.0"
# Pictures only a help browser, a tip or a splash of another size would read.
rm -rf "$out/share/gimp/3.0/help" "$out/share/gimp/3.0/tips" "$out/share/gimp/3.0/scripts"
# The splash is drawn by GIMP's Python, which these builds have not: a stand-in in its place would be shown in the Welcome
# dialog, so only the release's own picture is shipped.
sh "$here/splash.sh" "$out/share/gimp/3.0/images/gimp-splash.png"
# And the data of plug-ins that are not built.
for each in gimpressionist fractalexplorer gfig gflare; do rm -rf "${out:?}/share/gimp/3.0/$each"; done
cp -a "$linux/etc/gimp/3.0" "$out/etc/gimp/3.0"
cp -a "$W/deps/fork/share/mypaint-data/1.0/brushes" "$out/share/mypaint-data/1.0/brushes"
cat >> "$out/etc/gimp/3.0/gimprc" <<'RC'
(mypaint-brush-path "/orivon/app/share/mypaint-data/1.0/brushes")
RC
for name in file-png file-jpeg file-tiff file-webp; do
  mkdir -p "$out/lib/gimp/3.0/plug-ins/$name"
  ln -f "$programs/gimp-plugins.wasm" "$out/lib/gimp/3.0/plug-ins/$name/$name" 2> /dev/null || cp "$programs/gimp-plugins.wasm" "$out/lib/gimp/3.0/plug-ins/$name/$name"
done
du -sh "$out"
