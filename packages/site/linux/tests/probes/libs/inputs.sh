#!/bin/bash
# inputs.sh <files folder>: what the probes read while running: pictures made by ImageMagick, fonts from this computer and
# the base and gtk3 sets' data. The same files are read on Linux and in the tab.
set -u
d=$(mkdir -p "$1" && cd "$1" && pwd); img=$d/probe/img; fonts=$d/usr/share/fonts
sdk=$(cd "$(dirname "$0")" && pwd)/../../../../../sdk/bin/orivon-sdk.js
mkdir -p "$img" "$fonts" "$d/probe/extra" "$d/usr/share"
g() { convert -size 8x6 gradient:red-blue "$@"; }
g "$img/a.png"; g -colors 4 "PNG8:$img/pal.png"; g -depth 16 "PNG48:$img/deep.png"
g "$img/a.jpg"; g -interlace JPEG "$img/prog.jpg"; g -colorspace CMYK "$img/cmyk.jpg"; g -colorspace Gray "$img/gray.jpg"
for c in None LZW Zip JPEG RLE; do g -compress $c "$img/t-$c.tif"; done; g -monochrome -compress Group4 "$img/t-G4.tif"
g "$img/a.gif"; convert -delay 10 -size 8x6 xc:red xc:green xc:blue -loop 2 "$img/anim.gif"
g "BMP3:$img/a.bmp"; g "$img/a.ico"; g "$img/a.tga"; g "$img/a.ppm"; g "$img/a.xpm"; g -monochrome "$img/a.xbm"
g -define webp:lossless=true "$img/a.webp"; g -quality 60 "$img/lossy.webp"; convert -delay 6 -size 8x6 xc:red xc:blue -loop 3 -define webp:lossless=true "$img/anim.webp"
printf '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="6"><rect width="8" height="6" fill="#c00"/></svg>\n' > "$img/a.svg"
head -c 70 "$img/a.png" > "$img/cut.png"; head -c 200 "$img/a.jpg" > "$img/cut.jpg"; echo 'not a picture' > "$img/bad.png"
python3 -I "$(dirname "$0")/containers.py" "$img"
n=/usr/share/fonts/truetype/noto
cp "$n"/Noto{Sans,SansArabic,SansHebrew,SansDevanagari,SansThai}-Regular.ttf "$n/NotoColorEmoji.ttf" /usr/share/fonts/truetype/dejavu/DejaVuSans{,-*,Mono,Mono-*}.ttf "$fonts/"
f=$(fc-match -f '%{file}' 'Noto Sans CJK JP') && case $f in *CJK*) cp "$f" "$fonts/" ;; esac
cp /usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf "$d/probe/extra/extra.ttf"
mkdir -p "$d/probe/typelib"; cp /usr/lib/*/girepository-1.0/GLib-2.0.typelib "$d/probe/typelib/"
node "$sdk" linux data base gtk3 "$d/usr/share" --kind fork > /dev/null
cp "$(dirname "$0")/progs/res/words."{aff,dic} "$d/probe/"
