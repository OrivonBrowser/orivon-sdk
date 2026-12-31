#!/bin/bash
# Sound for Linux programs: PulseAudio's client libraries (libpulse, libpulse-simple) with pactl and pacat, and alsa-lib
# with its PulseAudio plugin linked in, all static, installed into $DEPS.
# pulse.sh fetch|linux|wasm|test-linux|test-host
# Needs the C library's checkout in ORIVON_C ($W/b), its toolchain and libc/dev.sh eh fork run. KIND=eh builds the eh kind.
UI=$(cd "$(dirname "$0")/.." && pwd); ORIVON_C=${ORIVON_C:-${W:?ORIVON_C names the checkout of the C library}/b}
# KIND is fork (C toolkits, the default) or eh (C++ with exceptions): each has a build folder and a $DEPS of its own.
KIND=${KIND:-fork}
PROG_OUT=${PROG_OUT:-${W:-$UI}/build/pulse$([ "$KIND" = fork ] || echo "-$KIND")}; DEPS=${DEPS:-${W:-$UI}/deps/$KIND}
. "$ORIVON_C/libc/orivon/programs/lang-glib/common.sh"
. "$(dirname "${BASH_SOURCE[0]}")/source.sh"
if [ "$KIND" = eh ]; then
  eval "fork_env_file () $(declare -f wasm_env_file | tail -n +2)"
  wasm_env_file () { fork_env_file; echo 'export WASIXCC_WASM_EXCEPTIONS=yes' >> "$OUT/wasm-env.sh"; }
  # This kind has no fork(), which the test of meson does not see: libpulse would start a daemon with it.
  eval "fork_cross_file () $(declare -f cross_file | tail -n +2)"
  cross_file () { fork_cross_file "$1"; sed -i '/^needs_exe_wrapper/a has_function_fork = false' "$1"; }
fi

PA=16.1 ALSA=1.2.11 PLUGINS=1.2.12 SNDFILE=1.2.2
PA_URL=$UBUNTU/p/pulseaudio/pulseaudio_16.1+dfsg1.orig.tar.xz PA_SUM=e471c61c47b6d95089be52a5122c87161a695b60534a0c8a36fe344310fd3d06
ALSA_URL=$UBUNTU/a/alsa-lib/alsa-lib_1.2.11.orig.tar.bz2 ALSA_SUM=9f3f2f69b995f9ad37359072fbc69a3a88bfba081fc83e9be30e14662795bb4d
PLUGINS_URL=https://codeload.github.com/alsa-project/alsa-plugins/tar.gz/refs/tags/v1.2.12 PLUGINS_SUM=55fccb55e6e195d73e93924b327f66d371001175c5bff70fdfd90bc026d496ba
SNDFILE_URL=https://codeload.github.com/libsndfile/libsndfile/tar.gz/refs/tags/1.2.2 SNDFILE_SUM=ffe12ef8add3eaca876f04087734e6e8e029350082f3251f565fa9da55b52121
OPTS="--prefix=/usr --sysconfdir=/etc --localstatedir=/var --libdir=lib --default-library=static --buildtype=release -Ddaemon=false -Dclient=true -Ddoxygen=false -Dman=false -Dtests=false -Ddatabase=simple -Dbashcompletiondir=no -Dzshcompletiondir=no -Dadrian-aec=false -Dipv6=true"
for o in oss-output dbus glib alsa x11 gsettings gtk systemd udev openssl fftw orc speex soxr samplerate asyncns avahi bluez5 jack lirc tcpwrap valgrind webrtc-aec gstreamer elogind consolekit; do
  [ $o = consolekit ] || OPTS="$OPTS -D$o=disabled"; done

sources () {
  fetch $PA_URL $PA_SUM
  fetch $ALSA_URL $ALSA_SUM
  fetch $PLUGINS_URL $PLUGINS_SUM alsa-plugins-$PLUGINS.tar.gz
  fetch $SNDFILE_URL $SNDFILE_SUM libsndfile-$SNDFILE.tar.gz
}
# Built for /usr, the paths a program sees, and laid out below this build's own folder: no path of this computer is compiled in.
staged () { # staged <stage folder>
  cp -a "$1/usr/." "$OUT/deps/"
  local pc; for pc in "$OUT"/deps/lib/pkgconfig/*.pc; do sed -i "s|^prefix=.*|prefix=$OUT/deps|; s|=/usr/|=$OUT/deps/|; s|=/usr\$|=$OUT/deps|; s|-L/usr/|-L$OUT/deps/|g; s|-I/usr/|-I$OUT/deps/|g" "$pc"; done
}
patched () { # patched <source folder under src> <patches folder>
  rm -rf "$OUT/src/$1-patched"; cp -a "$OUT/src/$1" "$OUT/src/$1-patched"
  local p; for p in "$UI/libs/patches/$2"/*.patch; do patch -s -p1 -d "$OUT/src/$1-patched" < "$p"; done
}

# libsndfile reads and writes the files that paplay and parecord are given. WAV, AIFF, AU and raw: no codec libraries.
sndfile () {
  [ -f "$OUT/deps/.sndfile" ] && return 0
  local dir=$OUT/sndfile-wasm; rm -rf "$dir"; cp -a "$OUT/src/libsndfile-$SNDFILE" "$dir"; own "$dir" "$OUT/deps"
  in_wasm "$dir" "cmake -S . -B out -DCMAKE_TOOLCHAIN_FILE=$ROOT/libc/orivon/programs/serve/wasix.cmake -DCMAKE_INSTALL_PREFIX='$OUT/deps' -DCMAKE_INSTALL_LIBDIR=lib -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DENABLE_EXTERNAL_LIBS=OFF -DENABLE_MPEG=OFF -DBUILD_PROGRAMS=OFF -DBUILD_EXAMPLES=OFF -DBUILD_TESTING=OFF -DENABLE_CPACK=OFF > configure.log 2>&1 && cmake --build out -j$JOBS > make.log 2>&1 && cmake --install out > install.log 2>&1" &&
    touch "$OUT/deps/.sndfile" || first_errors "$dir/make.log" "$dir/configure.log"
}

pulse () {
  [ -f "$OUT/deps/.pulse" ] && return 0
  patched pulseaudio-$PA pulse; meson_wasm pulse pulseaudio-$PA-patched $OPTS || return 1
  in_wasm "$OUT/pulse-wasm" "meson install -C build --no-rebuild --destdir '$OUT/pulse-wasm/stage' > install.log 2>&1" || return 1
  staged "$OUT/pulse-wasm/stage"
  # The client libraries' own private one goes beside them.
  mv "$OUT"/deps/lib/pulseaudio/*.a "$OUT/deps/lib/"
  # Static: what pkg-config calls private is needed by every program that links.
  local pc; for pc in "$OUT"/deps/lib/pkgconfig/libpulse*.pc; do sed -i 's/^Libs\.private: \(.*\)/Libs: \1/' "$pc"; awk '/^Libs:/ { sub(/^Libs: /, ""); libs = libs " " $0; next } { print } END { sub(/ -L[^ ]*\/pulseaudio/, "", libs); print "Libs:" libs }' "$pc" > "$pc.new" && mv "$pc.new" "$pc"; done
  touch "$OUT/deps/.pulse"
}

alsa () {
  [ -f "$OUT/deps/.alsa" ] && return 0
  patched alsa-lib-$ALSA alsa; local dir=$OUT/alsa-wasm; rm -rf "$dir"; cp -a "$OUT/src/alsa-lib-$ALSA-patched" "$dir"; own "$dir" "$OUT/deps"
  in_wasm "$dir" "./configure $CROSS --prefix=/usr --libdir=/usr/lib --sysconfdir=/etc --enable-static --disable-shared --with-libdl=no --without-versioned --disable-ucm --disable-topology --disable-rawmidi --disable-hwdep --disable-alisp --disable-python --disable-aload --with-pcm-plugins=adpcm,alaw,copy,lfloat,linear,mulaw,null,empty,plug,rate,route,softvol,ioplug,hooks --with-ctl-plugins=ext > configure.log 2>&1 && $MAKE_WASM > make.log 2>&1 && make install DESTDIR='$dir/stage' > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  staged "$dir/stage"
  rm -f "$OUT/deps/lib/pkgconfig/alsa-topology.pc" # --disable-topology installs it all the same, naming no library
  local pd=$OUT/plugin-wasm; rm -rf "$pd"; cp -a "$OUT/src/alsa-plugins-$PLUGINS/pulse" "$pd"; own "$pd"
  : > "$pd/config.h"
  in_wasm "$pd" "for f in pulse pcm_pulse ctl_pulse; do wasixcc -O2 -D_GNU_SOURCE -DPACKAGE_VERSION='\"$PLUGINS\"' -I. -I'$OUT/deps/include' -c \$f.c -o alsa_\$f.o || exit 1; done && llvm-ar rs '$OUT/deps/lib/libasound.a' alsa_*.o" > "$pd.log" 2>&1 || { first_errors "$pd.log"; return 1; }
  # A program that names -lasound alone, as on Linux, gets what the shared library would bring: the PulseAudio client.
  local one; for one in libpulse libpulsecommon-16.1 libsndfile; do
    printf 'create %s.new\naddlib %s\naddlib %s\nsave\nend\n' "$OUT/deps/lib/libasound.a" "$OUT/deps/lib/libasound.a" "$OUT/deps/lib/$one.a" | llvm-ar -M && mv "$OUT/deps/lib/libasound.a.new" "$OUT/deps/lib/libasound.a" || return 1
  done
  sed -i 's/^Libs: .*/Libs: -L${libdir} -lasound -lpulse -lpulsecommon-16.1 -lsndfile -lm -lpthread/' "$OUT/deps/lib/pkgconfig/alsa.pc"
  touch "$OUT/deps/.alsa"
}

# What was built, at the place other recipes look for it.
publish () {
  mkdir -p "$DEPS/lib/pkgconfig" "$DEPS/include" "$DEPS/bin"
  cp -a "$OUT/deps/include/." "$DEPS/include/"; cp -a "$OUT"/deps/lib/*.a "$DEPS/lib/"
  local pc; for pc in "$OUT"/deps/lib/pkgconfig/*.pc; do sed "s|$OUT/deps|$DEPS|g" "$pc" > "$DEPS/lib/pkgconfig/${pc##*/}"; done
  cp -a "$OUT"/deps/bin/{pactl,pacat,paplay,parec} "$DEPS/bin/" 2> /dev/null || true
  [ ! -d "$OUT/deps/share/alsa" ] || { mkdir -p "$DEPS/share"; cp -a "$OUT/deps/share/alsa" "$DEPS/share/"; }
}

linux () {
  # The judge is the same release of PulseAudio as the computer's own.
  local t; for t in pulseaudio pactl paplay parec; do command -v $t > /dev/null || { echo "missing: $t (apt install pulseaudio pulseaudio-utils)"; return 1; }; done
  pkg-config --exists alsa libpulse libpulse-simple sdl2 || { echo "missing: libasound2-dev libpulse-dev libasound2-plugins libsdl2-dev"; return 1; }
  pulseaudio --version
}
wasm () {
  sources; wasm_env_file; mkdir -p "$OUT/deps"; own "$OUT/deps"
  sndfile && pulse && alsa && publish
}
test_linux () { node "$UI/tests/sound/judge.ts" linux && node "$UI/tests/sound/programs.ts" linux; }
test_host () { node "$UI/tests/sound/judge.ts" host "$OUT" && node "$UI/tests/sound/programs.ts" host "$DEPS"; }
fetched () { sources; }
steps "$@"
