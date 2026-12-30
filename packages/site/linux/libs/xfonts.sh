#!/bin/bash
# xfonts.sh <folder>: the core fonts an X server of Linux has from Ubuntu's xfonts-base and xfonts-75dpi (9x15, helvetica,
# courier, times ...), into <folder>/misc and <folder>/75dpi with their fonts.dir and fonts.alias, and their notices into
# <folder>/licenses. Needs curl, dpkg-deb and mkfontdir. ORIVON_LIBS_WORK keeps the downloads.
set -eu
out=${1:?a folder}; dl=${ORIVON_LIBS_WORK:-${W:?W names a work folder}/build}/dl; mkdir -p "$dl" "$out/licenses"
pool=http://archive.ubuntu.com/ubuntu/pool
unpacked=$(mktemp -d); trap 'rm -rf "$unpacked"' EXIT
fetch () { # fetch <path below the pool> <sha256>
  local file=$dl/${1##*/}
  [ -f "$file" ] || { curl -sSfL --connect-timeout 20 --max-time 900 --retry 3 -o "$file.part.$$" "$pool/$1" && mv "$file.part.$$" "$file"; } || return 1
  echo "$2  $file" | sha256sum -c --status - || { echo "$file: the archive is not the pinned one" >&2; return 1; }
  dpkg-deb -x "$file" "$unpacked"
}
fetch main/x/xfonts-base/xfonts-base_1.0.5%2bnmu1_all.deb 5fbb9f9e954cdde7a5c1b1c3b6c1fe3b4bf4a3aedc952b7b9745afe5dd9dc1eb
fetch universe/x/xfonts-75dpi/xfonts-75dpi_1.0.5_all.deb 6ca4d80b0da82273379141391f38cdc02ef731fd28b50776272ec6339e562f22
for set in misc:xfonts-base 75dpi:xfonts-75dpi; do
  name=${set%:*}
  rm -rf "${out:?}/$name"; cp -r "$unpacked/usr/share/fonts/X11/$name" "$out/$name"
  cp "$unpacked/etc/X11/fonts/$name/${set#*:}.alias" "$out/$name/fonts.alias"
  cp "$unpacked/usr/share/doc/${set#*:}/copyright" "$out/licenses/${set#*:}-copyright"
  mkfontdir "$out/$name"
done
