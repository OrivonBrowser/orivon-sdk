#!/bin/bash
# SuperTuxKart 1.4 (GPL-3.0-or-later) with OpenGL ES, as a C++ program with exceptions (KIND=eh). The libraries it stands on
# beyond SDL 2 and the image and font ones are built here: libogg and libvorbis (BSD-3-Clause), OpenAL Soft over SDL 2
# (LGPL-2.0-or-later), Mbed TLS (Apache-2.0) and curl (curl). Its data is Ubuntu's supertuxkart-data (about 600 MB, licences
# in its package).
export KIND=eh
PROGRAM=supertuxkart
. "$(dirname "$0")/common.sh"
C=https://codeload.github.com
V=1.4 URL=$C/supertuxkart/stk-code/tar.gz/refs/tags/1.4 SUM=40ff14ce0e1fde05fa9f427bfe1f75917a6f4efbf2c1a86421a7f794d05189b9
fetched () {
  fetch $URL $SUM stk-code-$V.tar.gz
  fetch $C/xiph/ogg/tar.gz/refs/tags/v1.3.5 f6f1b04cfa4e98b70ffe775d5e302d9c6b98541f05159af6de2d6617817ed7d6 ogg-1.3.5.tar.gz
  fetch $C/xiph/vorbis/tar.gz/refs/tags/v1.3.7 270c76933d0934e42c5ee0a54a36280e2d87af1de3cc3e584806357e237afd13 vorbis-1.3.7.tar.gz
  fetch $C/kcat/openal-soft/tar.gz/refs/tags/1.23.1 dfddf3a1f61059853c625b7bb03de8433b455f2f79f89548cbcbd5edca3d4a4a openal-soft-1.23.1.tar.gz
  fetch $C/Mbed-TLS/mbedtls/tar.gz/refs/tags/v2.28.9 e4dbcf86a4fb31506482888560f02b161e0ecfb82fee0643abcfc86abee5817e mbedtls-2.28.9.tar.gz
  fetch $C/curl/curl/tar.gz/refs/tags/curl-8_5_0 8117d24a8c29a0c3aa160703eb487694f3d4aa72ea2067b45beb439ea4d47668 curl-8_5_0.tar.gz
}
# lib <name> <source folder> <marker> <cmake option>...: a library of $DEPS, built once.
lib () {
  local name=$1 src=$2 mark=$3; shift 3
  [ -f "$DEPS/$mark" ] && return 0
  build_tree $name-wasm $src && cmake_wasm $name-wasm "$@"
}
libraries () {
  lib ogg ogg-1.3.5 lib/libogg.a -DBUILD_TESTING=OFF -DINSTALL_DOCS=OFF &&
  lib vorbis vorbis-1.3.7 lib/libvorbisfile.a -DCMAKE_POLICY_VERSION_MINIMUM=3.5 &&
  lib openal openal-soft-1.23.1 lib/libopenal.a -DLIBTYPE=STATIC -DALSOFT_UTILS=OFF -DALSOFT_EXAMPLES=OFF -DALSOFT_TESTS=OFF \
    -DALSOFT_BACKEND_SDL2=ON -DALSOFT_REQUIRE_SDL2=ON -DALSOFT_BACKEND_PULSEAUDIO=OFF -DALSOFT_BACKEND_ALSA=OFF -DALSOFT_BACKEND_OSS=OFF \
    -DALSOFT_BACKEND_WAVE=OFF -DALSOFT_INSTALL_CONFIG=OFF -DALSOFT_INSTALL_HRTF_DATA=OFF -DALSOFT_INSTALL_AMBDEC_PRESETS=OFF &&
  lib mbedtls mbedtls-2.28.9 lib/libmbedtls.a -DENABLE_PROGRAMS=OFF -DENABLE_TESTING=OFF -DMBEDTLS_FATAL_WARNINGS=OFF &&
  lib curl curl-curl-8_5_0 lib/libcurl.a -DBUILD_SHARED_LIBS=OFF -DBUILD_CURL_EXE=OFF -DCURL_USE_MBEDTLS=ON -DCURL_USE_OPENSSL=OFF \
    -DBUILD_TESTING=OFF -DCURL_USE_LIBPSL=OFF -DCURL_USE_LIBSSH2=OFF -DUSE_NGHTTP2=OFF -DUSE_LIBIDN2=OFF -DCURL_ZSTD=OFF -DCURL_BROTLI=OFF -DCURL_DISABLE_LDAP=ON
}
OPTS="-DCHECK_ASSETS=OFF -DUSE_GLES2=ON -DUSE_SQLITE3=OFF -DUSE_SYSTEM_ENET=OFF -DUSE_SYSTEM_ANGELSCRIPT=OFF -DUSE_SYSTEM_WIIUSE=OFF -DBUILD_RECORDER=OFF -DUSE_WIIUSE=OFF -DUSE_CRYPTO_OPENSSL=OFF"
linux () {
  fetched && build_tree stk-linux stk-code-$V || return 1
  local dir=$OUT/stk-linux
  sandbox "$dir" sh -c "cmake -G Ninja -S src -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS='-include cstdio -include stdexcept' $OPTS > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
}
wasm () {
  fetched && libraries && build_tree stk-wasm stk-code-$V || return 1
  local libs="-lvorbisfile -lvorbis -logg -lcurl -lmbedtls -lmbedx509 -lmbedcrypto -lopenal -lSDL2 -lpulse-simple -lpulse -lpulsecommon-16.1 -lsndfile -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lharfbuzz -lfreetype -lpng -ljpeg -lz -lm"
  cmake_wasm stk-wasm $OPTS "-DCMAKE_EXE_LINKER_FLAGS=-L$DEPS/lib -L$DEPS/lib/pulseaudio" "-DCMAKE_CXX_STANDARD_LIBRARIES=$libs" "-DCMAKE_C_STANDARD_LIBRARIES=$libs" &&
    put "$OUT/stk-wasm/build/bin/supertuxkart"
}
data () {
  deb_file http://archive.ubuntu.com/ubuntu/pool/universe/s/supertuxkart/supertuxkart-data_1.4+dfsg-3ubuntu1_all.deb 269df8067b1b335aba9c3f6da8d04500567f5fe5fce84b5ee6b6973ea0493784 || return 1
  mkdir -p "$DIST/share/games"; cp -a "$DATA_TREE/usr/share/games/supertuxkart" "$DIST/share/games/"
  # Ubuntu's package links its fonts to the system's: the release's own stand in their place.
  fetched && cp -f --remove-destination "$OUT/src/stk-code-$V/data/ttf/"*.[ot]tf "$DIST/share/games/supertuxkart/data/ttf/"
}
test_linux () { data && picture 20 "$OUT/stk-linux" "SUPERTUXKART_DATADIR='$DIST/share/games/supertuxkart' ./build/bin/supertuxkart --windowed --screensize=800x600"; }
test_host () { echo "supertuxkart: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
