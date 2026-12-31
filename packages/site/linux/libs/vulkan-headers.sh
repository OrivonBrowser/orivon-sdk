#!/bin/bash
# The Khronos Vulkan headers (Apache-2.0 or MIT), installed for both builds. Run with the work folder's variables set: bash libs/vulkan-headers.sh
set -eu
: "${W:?}"
NAME=vulkan-headers V=vulkan-sdk-1.3.275.0 URL=https://codeload.github.com/KhronosGroup/Vulkan-Headers/tar.gz/refs/tags/$V FILE=vulkan-headers-$V.tar.gz
SUM=fcd2136a9feb0402820b334d8242773462cc47ed397aa20c8f4d04f7ea18d810
src=$W/deps/src/vulkan-headers; mkdir -p "$src"
dl=${ORIVON_LIBS_DL:-$src}; mkdir -p "$dl"
# Both kinds may be built at the same time and share the archive and the folder: one waits for the other.
exec 9> "$src.lock"; flock 9
[ -f "$dl/$FILE" ] || { curl -fsSL --max-time 120 --retry 3 -o "$dl/$FILE.part" "$URL" && mv "$dl/$FILE.part" "$dl/$FILE"; }
echo "$SUM  $dl/$FILE" | sha256sum -c --quiet
tar xzf "$dl/$FILE" -C "$src" --strip-components=1
for kind in ${ORIVON_KINDS:-fork eh}; do
  [ -d "$W/deps/$kind" ] || continue
  mkdir -p "$W/deps/$kind/include"
  cp -r "$src/include/vulkan" "$src/include/vk_video" "$W/deps/$kind/include/"
done
