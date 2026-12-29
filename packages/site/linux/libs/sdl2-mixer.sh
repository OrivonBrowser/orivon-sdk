#!/bin/bash
# SDL_mixer 2.8 for SDL 2, static: WAV, Ogg Vorbis (stb), MP3 (minimp3), FLAC (dr_flac) and MIDI (its own Timidity), all carried
# in its sources.
. "$(dirname "$0")/sdl-common.sh"
V=2.8.1 URL=https://codeload.github.com/libsdl-org/SDL_mixer/tar.gz/refs/tags/release-2.8.1 SUM=63804b4b2ba503865c0853f102231aeff489b1dfc6dea4750a69e2a8ef54b2bb
OPTS="-DBUILD_SHARED_LIBS=OFF -DSDL2MIXER_VENDORED=OFF -DSDL2MIXER_DEPS_SHARED=OFF -DSDL2MIXER_OPUS=OFF -DSDL2MIXER_MOD=OFF -DSDL2MIXER_WAVPACK=OFF -DSDL2MIXER_MIDI_FLUIDSYNTH=OFF -DSDL2MIXER_VORBIS=STB -DSDL2MIXER_MP3_MINIMP3=ON -DSDL2MIXER_SAMPLES=ON"
fetched () { fetch $URL $SUM sdl2-mixer-$V.tar.gz; }
linux () { fetched && build_tree sdl2-mixer-linux SDL_mixer-release-$V && cmake_linux sdl2-mixer-linux $OPTS && alias_static SDL2_mixer "$LDEPS"; }
wasm () {
  fetched && build_tree sdl2-mixer-wasm SDL_mixer-release-$V || return 1
  cmake_wasm sdl2-mixer-wasm $OPTS "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$STANDIN/lib" "-DCMAKE_C_STANDARD_LIBRARIES=-lEGL -lGLESv2 -lwayland-client -lffi $PULSE_LIBS" || return 1
  alias_static SDL2_mixer "$DEPS"
}
# Without a sound card: what SDL_mixer decodes is written to a file and compared (tests/sdl/decode.sh).
test_linux () { echo "sdl2-mixer: see tests/sdl/decode.sh"; }
test_host () { echo "sdl2-mixer: see tests/sdl/decode.sh"; }
steps "$@"
