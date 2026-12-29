#!/bin/bash
# SDL 2.32 with Wayland video, PulseAudio sound (where libpulse-simple is built) and OpenGL ES through EGL
# (desktop OpenGL where the program links libGL), static, with its test programs.
# SDL_VIDEO_STATIC_ANGLE is its own switch for an EGL that is linked in. Gamepads are read from
# /dev/input, which the program host serves, with inotify for one that comes or goes: there is no udev.
. "$(dirname "$0")/sdl-common.sh"
V=2.32.8 URL=https://codeload.github.com/libsdl-org/SDL/tar.gz/refs/tags/release-2.32.8 SUM=dd35e05644ae527848d02433bec24dd0ea65db59faecf1a0e5d1880c533dac2c
COMMON="-DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST=ON -DSDL_TESTS=${SDL_TESTS:-ON} -DSDL_X11=OFF -DSDL_KMSDRM=OFF -DSDL_VULKAN=ON -DSDL_OFFSCREEN=OFF \
  -DSDL_WAYLAND=ON -DSDL_WAYLAND_SHARED=OFF -DSDL_WAYLAND_LIBDECOR=OFF -DSDL_PULSEAUDIO_SHARED=OFF -DSDL_ALSA=OFF -DSDL_JACK=OFF \
  -DSDL_PIPEWIRE=OFF -DSDL_SNDIO=OFF -DSDL_OSS=OFF -DSDL_DBUS=OFF -DSDL_IBUS=OFF -DSDL_LIBUDEV=OFF -DSDL_HIDAPI=ON -DSDL_HIDAPI_LIBUSB=OFF"
fetched () { fetch $URL $SUM sdl2-$V.tar.gz; }
linux () { fetched && build_tree sdl2-linux SDL-release-$V && cmake_linux sdl2-linux $COMMON; }
wasm () {
  [ -f "$DEPS/include/GL/gl.h" ] || { echo "sdl2: desktop OpenGL needs the headers of libGL first (gl4es.sh)" >&2; return 1; }
  sound_or_say; fetched && build_tree sdl2-wasm SDL-release-$V && patched sdl2 "$OUT/sdl2-wasm/src" || return 1
  # The eh build has no fork(), which SDL calls to open a URL and to show a message box.
  local flags=-DSDL_VIDEO_STATIC_ANGLE=1
  [ "$KIND" != eh ] || flags="$flags -include $UILIBS/../programs/linked/sdl-eh.h"
  local SDL_MUST="SDL_VIDEO_OPENGL SDL_VIDEO_RENDER_OGL SDL_VIDEO_OPENGL_ES2 SDL_VIDEO_DRIVER_WAYLAND SDL_AUDIO_DRIVER_PULSEAUDIO"
  [ "$KIND" != fork ] || SDL_MUST="$SDL_MUST SDL_VIDEO_VULKAN"
  cmake_wasm sdl2-wasm $COMMON -DSDL_VULKAN=$([ "$KIND" = fork ] && echo ON || echo OFF) -DSDL_OPENGL=ON -DSDL_OPENGLES=ON -DSDL_RPATH=OFF \
    "-DCMAKE_C_FLAGS=$flags" "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$STANDIN/lib" \
    "-DCMAKE_C_STANDARD_LIBRARIES=-lEGL -lGLESv2 -lwayland-client -lffi $PULSE_LIBS"
  # EGL stands on the OpenGL ES library, which pkg-config of a static build would leave out.
  sed -i "/^Libs:/ s/$/ -lGLESv2 $PULSE_LIBS/" "$DEPS/lib/pkgconfig/sdl2.pc"
}
# SDL's own suite, with its dummy drivers; the programs with a window are compared by tests/sdl/window.sh.
test_linux () { sandbox "$OUT/sdl2-linux" sh -c "SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy ctest --test-dir build -j$JOBS --timeout 600 --output-on-failure ${ONLY:-} > test.log 2>&1"; tail -15 "$OUT/sdl2-linux/test.log"; }
test_host () {
  local dir=$OUT/sdl2-wasm; host_env "$dir"; wasm_setup; own "$dir"; wrap_tests "$dir/build/test"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM' HOSTRUN_SECONDS=600 SDL_VIDEODRIVER=dummy SDL_AUDIODRIVER=dummy; ctest --test-dir build -j$JOBS --timeout 600 --output-on-failure ${ONLY:-} > test.log 2>&1"; tail -15 "$dir/test.log"
}
steps "$@"
