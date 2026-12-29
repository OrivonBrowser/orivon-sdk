#!/bin/bash
# vkquake.sh: vkQuake 1.32.3.1, unmodified, built as its meson project with what pkg-config says of SDL2 and Vulkan, with
# LibreQuake 0.09's two pak files in $O/quake/files. For this computer too.
. "$(dirname "$0")/lib.sh"
get vkquake Novum/vkQuake refs/tags/1.32.3.1 10440837f98ce4aaeb215b95298a1197ce42d25fdc05d890669d5d71b211a591
kit fork
opts="-Ddo_userdirs=enabled -Duse_codec_mp3=disabled -Duse_codec_flac=disabled -Duse_codec_vorbis=disabled -Duse_codec_opus=disabled"
[ -d "$O/vkquake-wasm" ] || PKG_CONFIG=orivon-pkg-config meson setup "$O/vkquake-wasm" "$S/vkquake" --cross-file "$ORIVON_KIT/share/orivon.meson" $opts > "$O/vkquake.cfg" 2>&1
ninja -C "$O/vkquake-wasm" -j2 > "$O/vkquake.make" 2>&1 && cp "$O/vkquake-wasm/vkquake" "$O/wasm/vkquake.wasm" && echo "ok vkquake.build" || echo "not ok vkquake.build $(grep -m3 -E 'error|ERROR' "$O/vkquake.make" "$O/vkquake.cfg" | tr '\n' ' ')"
f=$O/quake/full.zip; mkdir -p "$O/quake/files/id1"
[ -f "$f" ] || curl -sSfL --max-time 900 -o "$f" https://github.com/lavenderdotpet/LibreQuake/releases/download/v0.09-beta/full.zip
echo "623e463b35811216244f9ba15e0c45abc1765288650b5e3d36a899b35e4bcf3d  $f" | sha256sum -c --status - && unzip -oqj "$f" full/id1/pak0.pak full/id1/pak1.pak -d "$O/quake/files/id1" && echo "ok vkquake.data"
[ -d "$O/vkquake-nat" ] || env -u PKG_CONFIG meson setup "$O/vkquake-nat" "$S/vkquake" $opts > "$O/vkquake-nat.cfg" 2>&1 || echo "not ok vkquake.linux-build"
ninja -C "$O/vkquake-nat" -j2 > "$O/vkquake-nat.make" 2>&1 && echo "ok vkquake.linux-build" || echo "not ok vkquake.linux-build"
