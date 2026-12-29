#!/bin/bash
# SDL 3.2 with Wayland video, PulseAudio sound (where libpulse is built) and OpenGL ES through EGL
# (desktop OpenGL where the program links libGL), static, with its test programs.
# SDL_VIDEO_STATIC_ANGLE is its own switch for an EGL that is linked in. Gamepads are read from
# /dev/input, which the program host serves, with inotify for one that comes or goes: there is no udev.
. "$(dirname "$0")/sdl-common.sh"
V=3.2.24 URL=https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-3.2.24 SUM=66c374ee7f786abcd8592d18fc5b18b1e3f1c67e923867eee5f9c503cb253afd
COMMON="-DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST_LIBRARY=ON -DSDL_TESTS=ON -DSDL_EXAMPLES=OFF -DSDL_X11=OFF -DSDL_KMSDRM=OFF -DSDL_VULKAN=ON -DSDL_OFFSCREEN=OFF \
  -DSDL_WAYLAND=ON -DSDL_WAYLAND_SHARED=OFF -DSDL_WAYLAND_LIBDECOR=OFF -DSDL_DEPS_SHARED=OFF -DSDL_ALSA=OFF -DSDL_JACK=OFF -DSDL_PIPEWIRE=OFF -DSDL_SNDIO=OFF \
  -DSDL_OSS=OFF -DSDL_DBUS=OFF -DSDL_IBUS=OFF -DSDL_LIBUDEV=OFF -DSDL_HIDAPI=ON -DSDL_HIDAPI_LIBUSB=OFF -DSDL_CAMERA=OFF"
fetched () { fetch $URL $SUM sdl3-$V.tar.gz; }
linux () { fetched && build_tree sdl3-linux SDL-release-$V && cmake_linux sdl3-linux $COMMON; }
wasm () {
  [ -f "$DEPS/include/GL/gl.h" ] || { echo "sdl3: desktop OpenGL needs the headers of libGL first (gl4es.sh)" >&2; return 1; }
  sound_or_say; fetched && build_tree sdl3-wasm SDL-release-$V && patched sdl3 "$OUT/sdl3-wasm/src" || return 1
  local SDL_MUST="SDL_VIDEO_OPENGL SDL_VIDEO_RENDER_OGL SDL_VIDEO_OPENGL_ES2 SDL_VIDEO_DRIVER_WAYLAND SDL_AUDIO_DRIVER_PULSEAUDIO"
  [ "$KIND" != fork ] || SDL_MUST="$SDL_MUST SDL_VIDEO_VULKAN"
  # SDL looks for desktop OpenGL by compiling against <GL/gl.h>, which only $DEPS holds.
  cmake_wasm sdl3-wasm $COMMON -DSDL_VULKAN=$([ "$KIND" = fork ] && echo ON || echo OFF) -DSDL_OPENGL=ON -DSDL_OPENGLES=ON -DSDL_RPATH=OFF \
    "-DCMAKE_REQUIRED_INCLUDES=$DEPS/include" \
    -DCMAKE_C_FLAGS=-DSDL_VIDEO_STATIC_ANGLE=1 "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$STANDIN/lib" "-DCMAKE_C_STANDARD_LIBRARIES=-lEGL -lGLESv2 -lwayland-client -lffi $PULSE_LIBS"
}
# SDL's own suite, with its dummy drivers; the programs with a window are compared by tests/sdl/window.sh.
test_linux () { sandbox "$OUT/sdl3-linux" sh -c "SDL_VIDEO_DRIVER=dummy SDL_AUDIO_DRIVER=dummy ctest --test-dir build -j$JOBS --timeout 600 --output-on-failure ${ONLY:-} > test.log 2>&1"; tail -15 "$OUT/sdl3-linux/test.log"; }
test_host () {
  local dir=$OUT/sdl3-wasm; host_env "$dir"; wasm_setup; own "$dir"; wrap_tests "$dir/build/test"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM' HOSTRUN_SECONDS=600 SDL_VIDEO_DRIVER=dummy SDL_AUDIO_DRIVER=dummy; ctest --test-dir build -j$JOBS --timeout 600 --output-on-failure ${ONLY:-} > test.log 2>&1"; tail -15 "$dir/test.log"
}
steps "$@"
