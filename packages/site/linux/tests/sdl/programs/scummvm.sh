#!/bin/bash
# ScummVM 2.9.1 with the engines of the two free games of Ubuntu's archive (Beneath a Steel Sky, Flight of the Amazon Queen), SDL 2,
# unpatched. Built under $OUT; the program is $OUT/scummvm-wasm/src/scummvm. --host=riscv32-linux-musl: its configure takes any
# wasm32-* for Emscripten.
. "$(dirname "$0")/../../../libs/sdl-common.sh"
V=2.9.1 URL=https://codeload.github.com/scummvm/scummvm/tar.gz/refs/tags/v2.9.1 SUM=934762207a78193cd7dada4947f1cebe06575db452b3cd0f247b229a7d8b4c1f
OPTS="--backend=sdl --disable-all-engines --enable-engine=sky,queen --enable-release --disable-debug --disable-opengl-game --opengl-mode=none --disable-mt32emu --disable-fluidsynth --disable-timidity --disable-alsa --disable-libcurl --disable-sdlnet --disable-cloud --disable-nasm --disable-freetype2 --disable-readline --disable-tts --disable-lua --disable-sparkle --disable-updates --disable-taskbar --disable-system-dialogs --disable-eventrecorder --disable-mpeg2 --disable-theoradec --disable-faad --disable-mad --disable-vorbis --disable-tremor --disable-flac --disable-a52 --disable-jpeg --disable-png --disable-gif --disable-fribidi --disable-discord --disable-enet --disable-gtk --disable-vpx --disable-mikmod --disable-openmpt --disable-sonivox"
fetched () { fetch $URL $SUM scummvm-$V.tar.gz; }
linux () {
  fetched && build_tree scummvm-linux scummvm-$V || return 1; local dir=$OUT/scummvm-linux
  sandbox "$dir" sh -c "cd src && ./configure $OPTS --with-sdl-prefix='$LDEPS/bin' > ../configure.log 2>&1 && make -j$JOBS > ../make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
}
wasm () {
  fetched && build_tree scummvm-wasm scummvm-$V || return 1; local dir=$OUT/scummvm-wasm; wasm_setup
  in_wasm "$dir" "export LDFLAGS='-L$DEPS/lib -L$DEPS/lib/pulseaudio -L$STANDIN/lib' LIBS='-lpulse-simple -lpulse -lpulsecommon-16.1 $PULSE_LIBS -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi'; cd src && ./configure $OPTS --host=riscv32-linux-musl --with-sdl-prefix='$DEPS/bin' > ../configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=$([ "$KIND" = fork ] && echo yes || echo no) make -j$JOBS > ../make.log 2>&1" ||
    first_errors "$dir/make.log" "$dir/configure.log"
}
test_linux () { echo "scummvm: see tests/sdl/linux-window.sh"; }
test_host () { echo "scummvm: it needs a window"; }
steps "$@"
