#!/bin/bash
# fc-cache.sh <fonts folder> <out folder>: fontconfig's cache of the fonts a page ships, made by the wasm fc-cache on the host, so
# that it has the word size the programs read. It is for fonts served at /usr/share/fonts with the cache at
# /var/cache/fontconfig. A site's shipped folders have the time 0 in a page, so they have it here too.
NAME=fc-cache V=1
. "$(dirname "$0")/common.sh"
fonts=${1:?the folder of fonts}; out=${2:?where to put the cache}; at=${3:-/usr/share/fonts}   # where a program sees the fonts
dir=$WORK/$KIND/fc-cache; fresh_dir "$dir"; on=${at#/orivon/app}   # the program's own folder is the root of the run
mkdir -p "$dir$on" "$dir/var/cache/fontconfig" "$dir/etc" "$out"
cp -a "$fonts/." "$dir$on/"; cp -a "$DEPS/etc/fonts" "$dir/etc/"; cp "$DEPS/bin/fc-cache" "$dir/fc-cache"
[ "$at" = /usr/share/fonts ] || sed -i "s|>/usr/share/fonts<|>$at<|" "$dir/etc/fonts/fonts.conf"
own "$dir"
find "$dir$on" -depth -type d -exec touch -d @0 {} +
wasm_env_file; host_env "$dir"
# fc-cache also ends with an error for a folder of this computer's own fonts that it sees and cannot write a cache of:
# what counts is that the cache of the fonts given is there.
in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; '$HERE/hostrun' ./fc-cache -s -f" || true
ls "$dir"/var/cache/fontconfig/*.cache-* > /dev/null 2>&1 && cp "$dir"/var/cache/fontconfig/* "$out/" && echo "cache of $(ls "$out" | wc -l) folders in $out"
