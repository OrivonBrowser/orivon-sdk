#!/bin/bash
# The libraries SDL stands on, until their own recipes are built: libwayland (client and cursor), xkbcommon, and EGL, OpenGL ES
# and wayland-egl that link and answer "none". Installed under $STANDIN, which the recipes search after $DEPS.
. "$(dirname "$0")/../../libs/sdl-common.sh"
W_V=1.22.0
standin_wayland () {
  [ -f "$STANDIN/.wayland" ] && return 0
  fetch $UBUNTU/w/wayland/wayland_$W_V.orig.tar.gz "$WAYLAND_SUM"; build_tree wayland wayland-$W_V; local dir=$OUT/wayland
  cat > "$dir/build.sh" <<'END'
set -e
cd src/src
wayland-scanner private-code < ../protocol/wayland.xml > wayland-protocol.c
wayland-scanner client-header < ../protocol/wayland.xml > wayland-client-protocol.h
sed -e 's/@WAYLAND_VERSION_MAJOR@/1/;s/@WAYLAND_VERSION_MINOR@/22/;s/@WAYLAND_VERSION_MICRO@/0/;s/@WAYLAND_VERSION@/1.22.0/' wayland-version.h.in > wayland-version.h
printf '#define PACKAGE_VERSION "1.22.0"\n#define HAVE_ACCEPT4 1\n#define HAVE_MKOSTEMP 1\n#define HAVE_POSIX_FALLOCATE 1\n#define HAVE_PRCTL 1\n#define HAVE_MEMFD_CREATE 1\n#define HAVE_MREMAP 1\n#define HAVE_STRNDUP 1\n' > ../config.h
for f in wayland-client.c connection.c wayland-os.c wayland-util.c wayland-protocol.c; do wasixcc -O2 -D_GNU_SOURCE -I. -I.. -include ../config.h -c $f; done
llvm-ar rcs libwayland-client.a wayland-client.o connection.o wayland-os.o wayland-util.o wayland-protocol.o
cp ../cursor/wayland-cursor.h ../cursor/xcursor.h ../cursor/os-compatibility.h . ; for f in ../cursor/wayland-cursor.c ../cursor/xcursor.c ../cursor/os-compatibility.c; do wasixcc -O2 -D_GNU_SOURCE -DICONDIR='"/usr/share/icons"' -I. -I.. -include ../config.h -c $f; done
llvm-ar rcs libwayland-cursor.a wayland-cursor.o xcursor.o os-compatibility.o
p=$1; mkdir -p $p/include $p/lib/pkgconfig
cp wayland-client.h wayland-client-core.h wayland-client-protocol.h wayland-util.h wayland-version.h wayland-cursor.h $p/include/
cp libwayland-client.a libwayland-cursor.a $p/lib/
END
  wasm_setup; own "$dir" "$STANDIN"; in_wasm "$dir" "sh build.sh '$STANDIN' > make.log 2>&1" || { first_errors "$dir/make.log"; return 1; }
  pc wayland-client 1.22.0 '-lwayland-client -lffi'; pc wayland-cursor 1.22.0 '-lwayland-cursor'; touch "$STANDIN/.wayland"
}
pc () { printf 'prefix=%s\nincludedir=${prefix}/include\nlibdir=${prefix}/lib\nName: %s\nDescription: %s\nVersion: %s\nLibs: -L${libdir} %s\nCflags: -I${includedir}\n' "$STANDIN" "$1" "$1" "$2" "$3" > "$STANDIN/lib/pkgconfig/$1.pc"; }
standin_egl () {
  [ -f "$STANDIN/.egl" ] && return 0
  mkdir -p "$STANDIN/include" "$STANDIN/lib/pkgconfig"; own "$STANDIN"
  cp -r /usr/include/EGL /usr/include/GLES2 /usr/include/GLES3 /usr/include/KHR "$STANDIN/include/"
  cp /usr/include/wayland-egl*.h "$STANDIN/include/"
  local dir=$OUT/egl; rm -rf "$dir"; mkdir -p "$dir"; cp "$UILIBS/../tests/sdl/egl-standin.c" "$dir/"
  wasm_setup; own "$dir" "$STANDIN"
  in_wasm "$dir" "wasixcc -O2 -I'$STANDIN/include' -c egl-standin.c && llvm-ar rcs '$STANDIN/lib/libEGL.a' egl-standin.o && llvm-ar rcs '$STANDIN/lib/libwayland-egl.a' egl-standin.o && : > e.c && wasixcc -c e.c && llvm-ar rcs '$STANDIN/lib/libGLESv2.a' e.o" || return 1
  pc egl 1.5 '-lEGL'; pc glesv2 3.0 '-lGLESv2'; pc wayland-egl 18.1.0 '-lwayland-egl'; touch "$STANDIN/.egl"
}
standin_xkbcommon () {
  [ -f "$STANDIN/.xkbcommon" ] && return 0
  fetch https://codeload.github.com/xkbcommon/libxkbcommon/tar.gz/refs/tags/xkbcommon-1.6.0 "$XKB_SUM" libxkbcommon-1.6.0.tar.gz
  build_tree xkb libxkbcommon-xkbcommon-1.6.0; local dir=$OUT/xkb
  wasm_setup; cross_file "$dir/cross.ini"; host_env "$dir"; own "$dir" "$STANDIN"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS; meson setup build src --cross-file cross.ini --prefix='$STANDIN' -Ddefault_library=static -Denable-x11=false -Denable-docs=false -Denable-tools=false -Denable-wayland=false -Denable-xkbregistry=false -Dxkb-config-root=/usr/share/X11/xkb -Dx-locale-root=/usr/share/X11/locale > configure.log 2>&1 && ninja -C build -j$JOBS libxkbcommon.a > make.log 2>&1 && meson install -C build --no-rebuild > install.log 2>&1" || { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  touch "$STANDIN/.xkbcommon"
}
WAYLAND_SUM=b1b023a31902286e476e109ed48070a815d3ab5f615daec29e9635188881eece
XKB_SUM=4aa6c1cad7dce1238d6f48b6729f1998c7e3f0667a21100d5268c91a5830ad7b
mkdir -p "$STANDIN"
[ -f "$DEPS/lib/pkgconfig/wayland-client.pc" ] || standin_wayland
[ -f "$DEPS/lib/pkgconfig/egl.pc" ] || standin_egl
[ -f "$DEPS/lib/pkgconfig/xkbcommon.pc" ] || standin_xkbcommon
