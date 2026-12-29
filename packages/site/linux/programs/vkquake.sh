#!/bin/bash
# vkQuake 1.32.3.1 (GPL-2.0-or-later) with SDL 2 and Vulkan, without the music codecs. Its game data is LibreQuake 0.09
# (models, textures, sounds BSD-3-Clause; QuakeC GPL-2.0). SDL must be built with its Vulkan support.
PROGRAM=vkquake
. "$(dirname "$0")/common.sh"
V=1.32.3.1 URL=https://codeload.github.com/Novum/vkQuake/tar.gz/refs/tags/$V SUM=10440837f98ce4aaeb215b95298a1197ce42d25fdc05d890669d5d71b211a591
# Saves go below the home folder (~/.vkquake): the game's own files are read-only in a site, as /usr/share is.
OPTS="-Ddo_userdirs=enabled -Duse_codec_mp3=disabled -Duse_codec_flac=disabled -Duse_codec_vorbis=disabled -Duse_codec_opus=disabled"
fetched () { fetch $URL $SUM vkquake-$V.tar.gz; }
linux () {
  fetched && build_tree vkquake-linux vkQuake-$V || return 1
  local dir=$OUT/vkquake-linux
  sandbox "$dir" sh -c "meson setup build src $OPTS > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
}
wasm () {
  grep -q 'define SDL_VIDEO_VULKAN 1' "$DEPS/include/SDL2/SDL_config.h" || { echo "vkquake: SDL was built without Vulkan (libs/sdl2.sh: -DSDL_VULKAN=ON)" >&2; return 1; }
  fetched && build_tree vkquake-wasm vkQuake-$V || return 1
  local dir=$OUT/vkquake-wasm link a
  wasm_setup; cross_file "$dir/cross.ini"; host_env "$dir"; cp "$PROGRAMS/linked/vulkan-dlopen.c" "$dir/"; own "$dir"
  link="'-L$DEPS/lib', '-L$DEPS/lib/pulseaudio', '$dir/vulkan-dlopen.o', '-Wl,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose', '-Wl,-u,dlopen,-u,dlsym,-u,dlclose'"
  for a in pulse-simple pulse pulsecommon-16.1 sndfile vulkan EGL GLESv2 wayland-client wayland-cursor wayland-egl xkbcommon ffi m; do link="$link, '-l$a'"; done
  sed -i "s|^c_link_args = .*|c_link_args = [$link, '-O2']|" "$dir/cross.ini"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; wasixcc -O2 -I$DEPS/include -c vulkan-dlopen.c && unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS &&
    meson setup build src --cross-file cross.ini $OPTS > configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=yes ninja -C build -j$JOBS > make.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  put "$dir/build/vkquake"
}
data () {
  local zip=$OUT/dl/librequake-0.09-full.zip to=$OUT/data/librequake
  [ -f "$zip" ] || { curl -sSfL --connect-timeout 20 --max-time 1800 -o "$zip.part" https://github.com/lavenderdotpet/LibreQuake/releases/download/v0.09-beta/full.zip && mv "$zip.part" "$zip"; } || return 1
  echo "623e463b35811216244f9ba15e0c45abc1765288650b5e3d36a899b35e4bcf3d  $zip" | sha256sum -c --status - || { echo "$zip: not the pinned one" >&2; return 1; }
  mkdir -p "$to" "$DIST/share/games/quake/id1"
  unzip -oqj "$zip" full/id1/pak0.pak full/id1/pak1.pak -d "$to" && cp "$to"/pak?.pak "$DIST/share/games/quake/id1/"
}
test_linux () { data && picture 8 "$OUT/vkquake-linux" "./build/vkquake -basedir '$DIST/share/games/quake' -width 640 -height 480 -window"; }
test_host () { echo "vkquake: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
