#!/bin/bash
# SDL_net 2.2 for SDL 2, static.
. "$(dirname "$0")/sdl-common.sh"
V=2.2.0 URL=https://codeload.github.com/libsdl-org/SDL_net/tar.gz/refs/tags/release-2.2.0 SUM=08d741282c0c22b82ed134f09cd319803132289cae06fb47b5ada2752faf0493
OPTS="-DBUILD_SHARED_LIBS=OFF -DSDL2NET_SAMPLES=OFF"
fetched () { fetch $URL $SUM sdl2-net-$V.tar.gz; }
linux () { fetched && build_tree sdl2-net-linux SDL_net-release-$V && cmake_linux sdl2-net-linux $OPTS && alias_static SDL2_net "$LDEPS"; }
wasm () {
  fetched && build_tree sdl2-net-wasm SDL_net-release-$V || return 1
  cmake_wasm sdl2-net-wasm $OPTS || return 1
  alias_static SDL2_net "$DEPS"
}
test_linux () { echo "sdl2-net: it has no tests"; }
test_host () { echo "sdl2-net: it has no tests"; }
steps "$@"
