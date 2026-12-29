#!/bin/bash
# SDL_ttf 2.24 for SDL 2, static, over FreeType (freetype.sh builds it). No HarfBuzz: no program of ours asks for shaping.
. "$(dirname "$0")/sdl-common.sh"
V=2.24.0 URL=https://codeload.github.com/libsdl-org/SDL_ttf/tar.gz/refs/tags/release-2.24.0 SUM=2c45241a56203a59d66ec6b4eae9457e5675fc609376566a257391fd29d341a2
OPTS="-DBUILD_SHARED_LIBS=OFF -DSDL2TTF_VENDORED=OFF -DSDL2TTF_HARFBUZZ=OFF -DSDL2TTF_SAMPLES=ON"
fetched () { fetch $URL $SUM sdl2-ttf-$V.tar.gz; }
linux () { fetched && build_tree sdl2-ttf-linux SDL_ttf-release-$V && cmake_linux sdl2-ttf-linux $OPTS && alias_static SDL2_ttf "$LDEPS"; }
wasm () {
  fetched && build_tree sdl2-ttf-wasm SDL_ttf-release-$V || return 1
  cmake_wasm sdl2-ttf-wasm $OPTS "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$STANDIN/lib" "-DCMAKE_C_STANDARD_LIBRARIES=-lpng16 -lz -lEGL -lGLESv2 -lwayland-client -lffi $PULSE_LIBS" || return 1
  alias_static SDL2_ttf "$DEPS"
}
test_linux () { echo "sdl2-ttf: see tests/sdl/decode.sh"; }
test_host () { echo "sdl2-ttf: see tests/sdl/decode.sh"; }
steps "$@"
