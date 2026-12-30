#!/bin/bash
# SDL_image 2.8 for SDL 2, static. PNG, JPEG and the other common formats are read by the decoders it carries (stb and its own);
# WebP and TIFF by the base libraries.
. "$(dirname "$0")/sdl-common.sh"
V=2.8.8 URL=https://codeload.github.com/libsdl-org/SDL_image/tar.gz/refs/tags/release-2.8.8 SUM=2bd2c17cab3744ebfe7351ded8c70dc2078d8c7c24eb9f4ebb1b26a623e2a747
OPTS="-DBUILD_SHARED_LIBS=OFF -DSDL2IMAGE_VENDORED=OFF -DSDL2IMAGE_DEPS_SHARED=OFF -DSDL2IMAGE_BACKEND_STB=ON -DSDL2IMAGE_AVIF=OFF -DSDL2IMAGE_JXL=OFF -DSDL2IMAGE_TIF=ON -DSDL2IMAGE_WEBP=ON -DSDL2IMAGE_SAMPLES=ON -DSDL2IMAGE_TESTS=OFF"
fetched () { fetch $URL $SUM sdl2-image-$V.tar.gz; }
linux () { fetched && build_tree sdl2-image-linux SDL_image-release-$V && cmake_linux sdl2-image-linux $OPTS && alias_static SDL2_image "$LDEPS"; }
# A Makefile written for the shared library names SDL2_image alone, and its table of formats holds every decoder: the
# libraries it stands on are inside the static one.
with_decoders () { # with_decoders <lib folder>
  local script n; script="create $1/libSDL2_image.new"
  for n in SDL2_image tiff webpdemux webp sharpyuv jpeg z; do script="$script"$'\n'"addlib $1/lib$n.a"; done
  printf '%s\nsave\nend\n' "$script" | llvm-ar -M && mv "$1/libSDL2_image.new" "$1/libSDL2_image.a"
}
wasm () {
  fetched && build_tree sdl2-image-wasm SDL_image-release-$V || return 1
  cmake_wasm sdl2-image-wasm $OPTS "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$STANDIN/lib" "-DCMAKE_C_STANDARD_LIBRARIES=-lEGL -lGLESv2 -lwayland-client -lffi $PULSE_LIBS" || return 1
  alias_static SDL2_image "$DEPS"
  with_decoders "$DEPS/lib" || return 1
  # Its .pc names none of what a static link of it needs.
  sed -i 's/^Requires.private:.*/Requires.private: libtiff-4 libwebpdemux libwebp/' "$DEPS/lib/pkgconfig/SDL2_image.pc"
}
# Its samples are the test: each picture of its test folder, read by both builds, gives the same size and pixels.
test_linux () { sandbox "$OUT/sdl2-image-linux" sh -c "SDL_VIDEODRIVER=dummy sh -c 'for f in src/test/*.png src/test/*.bmp src/test/*.jpg src/test/*.gif src/test/*.svg; do [ -f \$f ] && ./build/showimage -save /tmp/out.bmp \$f; done' > test.log 2>&1"; tail -5 "$OUT/sdl2-image-linux/test.log"; }
test_host () { echo "sdl2-image: no suite beyond what its samples need a window for"; }
steps "$@"
