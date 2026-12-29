#!/bin/bash
# supertuxkart.sh [libs]: SuperTuxKart 1.4 built for the eh build with the released kit. The eh sets have no SDL 2, so it and
# what the game stands on are built first. SRC holds the unpacked sources (Ubuntu noble's libsdl2, libogg, libvorbis,
# openal-soft, mbedtls, curl, and stk-code 1.4 from its repository); OUT takes the build. The program is OUT/build/stk/bin.
# Before the first run: empty archives OUT/deps/lib/libresolv.a if the sysroot has none.
here=$(cd "$(dirname "$0")" && pwd)
S=${SRC:?a folder of the unpacked sources}; B=${OUT:?a work folder}/build; D=$OUT/deps; SDL=$S/libsdl2-2.30.0+dfsg; set -e; mkdir -p $B $D
export PKG_CONFIG_LIBDIR=$D/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR ORIVON_PKG_CONFIG_LIBDIR=$D/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR
cm () { n=$1 src=$2; shift 2; [ -f $B/$n.done ] && return 0; echo "== $n $(date +%T)"; rm -rf $B/$n
  cmake -G Ninja -S $src -B $B/$n -DCMAKE_TOOLCHAIN_FILE=$K/share/orivon.cmake -DORIVON_BUILD=eh -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=$D "-DCMAKE_PREFIX_PATH=$D;$P" "-DCMAKE_FIND_ROOT_PATH=$D;$P" -DCMAKE_POLICY_VERSION_MINIMUM=3.5 "$@" > $B/$n.conf 2>&1
  nice ninja -C $B/$n -j2 > $B/$n.make 2>&1; cmake --install $B/$n > $B/$n.inst 2>&1; touch $B/$n.done; }
cm sdl2 $SDL -DSDL_SHARED=OFF -DSDL_STATIC=ON -DSDL_TEST=OFF -DSDL_X11=OFF -DSDL_KMSDRM=OFF -DSDL_VULKAN=OFF -DSDL_OPENGL=OFF -DSDL_OPENGLES=ON -DSDL_OFFSCREEN=OFF -DSDL_WAYLAND=ON -DSDL_WAYLAND_SHARED=OFF -DSDL_WAYLAND_LIBDECOR=OFF -DSDL_PULSEAUDIO=OFF -DSDL_ALSA=OFF -DSDL_JACK=OFF -DSDL_PIPEWIRE=OFF -DSDL_SNDIO=OFF -DSDL_OSS=OFF -DSDL_DBUS=OFF -DSDL_IBUS=OFF -DSDL_LIBUDEV=OFF -DSDL_HIDAPI=OFF "-DCMAKE_C_FLAGS=-DSDL_VIDEO_STATIC_ANGLE=1 -include $here/../../../../programs/linked/sdl-eh.h" "-DCMAKE_C_STANDARD_LIBRARIES=-lEGL -lGLESv2 -lwayland-client -lffi"
sed -i "/^Libs:/ s/$/ -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi/" $D/lib/pkgconfig/sdl2.pc
cm ogg $S/libogg-1.3.5 -DBUILD_TESTING=OFF -DINSTALL_DOCS=OFF
cm vorbis $S/libvorbis-1.3.7 -DOGG_INCLUDE_DIR=$D/include -DOGG_LIBRARY=$D/lib/libogg.a
cm openal $S/openal-soft-1.23.1 -DLIBTYPE=STATIC -DALSOFT_UTILS=OFF -DALSOFT_EXAMPLES=OFF -DALSOFT_TESTS=OFF -DALSOFT_BACKEND_SDL2=ON -DALSOFT_REQUIRE_SDL2=ON -DSDL2_DIR=$D/lib/cmake/SDL2 -DALSOFT_BACKEND_PULSEAUDIO=OFF -DALSOFT_BACKEND_ALSA=OFF -DALSOFT_BACKEND_OSS=OFF -DALSOFT_BACKEND_WAVE=OFF -DALSOFT_INSTALL_CONFIG=OFF -DALSOFT_INSTALL_HRTF_DATA=OFF -DALSOFT_INSTALL_AMBDEC_PRESETS=OFF
cm mbedtls $S/mbedtls-2.28.8 -DENABLE_PROGRAMS=OFF -DENABLE_TESTING=OFF -DMBEDTLS_FATAL_WARNINGS=OFF
cm curl $S/curl-8.5.0 -DBUILD_SHARED_LIBS=OFF -DBUILD_CURL_EXE=OFF -DCURL_USE_MBEDTLS=ON -DCURL_USE_OPENSSL=OFF -DMBEDTLS_INCLUDE_DIRS=$D/include -DMBEDTLS_LIBRARY=$D/lib/libmbedtls.a -DMBEDX509_LIBRARY=$D/lib/libmbedx509.a -DMBEDCRYPTO_LIBRARY=$D/lib/libmbedcrypto.a -DBUILD_TESTING=OFF -DCURL_USE_LIBPSL=OFF -DCURL_USE_LIBSSH2=OFF -DUSE_NGHTTP2=OFF -DUSE_LIBIDN2=OFF -DCURL_ZSTD=OFF -DCURL_BROTLI=OFF -DCURL_DISABLE_LDAP=ON
echo libs done $(date +%T)
libs="-lvorbisfile -lvorbis -logg -lcurl -lmbedtls -lmbedx509 -lmbedcrypto -lopenal -lSDL2 -lEGL -lGLESv2 -lwayland-client -lwayland-cursor -lwayland-egl -lxkbcommon -lffi -lharfbuzz -lfreetype -lpng -ljpeg -lz -lm"
[ "${1:-}" = libs ] && exit 0
cm stk $S/stk-code-1.4 -DCHECK_ASSETS=OFF -DUSE_GLES2=ON -DCMAKE_SKIP_RPATH=ON -DUSE_SQLITE3=OFF -DUSE_SYSTEM_ENET=OFF -DUSE_SYSTEM_ANGELSCRIPT=OFF -DUSE_SYSTEM_WIIUSE=OFF -DBUILD_RECORDER=OFF -DUSE_WIIUSE=OFF -DUSE_CRYPTO_OPENSSL=OFF -DSDL2_INCLUDEDIR=$D/include/SDL2 -DPTHREAD_LIBRARY=$ORIVON_KIT/sysroots/sysroot-exnref-eh/lib/wasm32-wasi/libpthread.a -DLIBRESOLV_LIBRARY=$D/lib/libresolv.a -DSDL2_LIBRARY=$D/lib/libSDL2.a -DOPENAL_LIBRARY=$D/lib/libopenal.a -DOPENAL_INCLUDE_DIR=$D/include/AL -DOGGVORBIS_VORBIS_LIBRARY=$D/lib/libvorbis.a -DOGGVORBIS_VORBISFILE_LIBRARY=$D/lib/libvorbisfile.a -DOGGVORBIS_OGG_LIBRARY=$D/lib/libogg.a -DVORBIS_INCLUDE_DIR=$D/include -DOGGVORBIS_VORBIS_INCLUDE_DIR=$D/include -DOGGVORBIS_OGG_INCLUDE_DIR=$D/include -DVORBISFILE_LIBRARY=$D/lib/libvorbisfile.a -DVORBIS_LIBRARY=$D/lib/libvorbis.a -DOGG_LIBRARY=$D/lib/libogg.a -DOGG_INCLUDE_DIR=$D/include -DCURL_LIBRARY=$D/lib/libcurl.a -DCURL_INCLUDE_DIR=$D/include -DMBEDTLS_INCLUDE_DIRS=$D/include -DMBEDTLS_LIBRARY=$D/lib/libmbedtls.a -DMBEDCRYPTO_LIBRARY=$D/lib/libmbedcrypto.a -DMBEDX509_LIBRARY=$D/lib/libmbedx509.a "-DCMAKE_CXX_FLAGS=-include cstdio -include stdexcept" "-DCMAKE_EXE_LINKER_FLAGS=-L$D/lib" "-DCMAKE_CXX_STANDARD_LIBRARIES=$libs" "-DCMAKE_C_STANDARD_LIBRARIES=$libs"
echo stk done $(date +%T)

