#!/bin/bash
# build.sh <fork|eh> <prefix>: libGLESv2, libEGL and libwayland-egl as static libraries with pkg-config files, built with
# wasixcc (scripts/env.sh of the C library sourced). WAYLAND_INCLUDE names libwayland's headers, else <prefix>/include.
set -eu
kind=${1:?fork or eh}; prefix=${2:?prefix}; here=$(cd "$(dirname "$0")" && pwd)
case $kind in
  fork) export WASIXCC_WASM_EXCEPTIONS=no WASIXCC_PIC=no ;;
  eh) export WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no ;;
  *) echo "no such kind: $kind" >&2; exit 64 ;;
esac
export WASIXCC_RUN_WASM_OPT=no
# A library whose version is not the one written would be refused by the page, or worse, taken for another.
! command -v node > /dev/null || node "$here/../protocol.mjs" --check
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
mkdir -p "$prefix/lib/pkgconfig" "$prefix/include" "$out/wayland"
wayland=${WAYLAND_INCLUDE:-$prefix/include}
for f in wayland-client.h wayland-client-core.h wayland-client-protocol.h wayland-util.h wayland-version.h wayland-egl.h wayland-egl-core.h; do
  cp "$wayland/$f" "$out/wayland/"
done
wayland-scanner client-header "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1-client.h"
wayland-scanner private-code "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1.c"
cc () { wasixcc -c -O2 -Wall -Wextra -Wno-unused-parameter -ffunction-sections -I"$here/include" -I"$here" -I"$here/.." -I"$out" -I"$out/wayland" "$@"; }
build () { # build <library> <source>...
  local name=$1 objects=(); shift
  for s in "$@"; do local o=$out/$name-$(basename "${s%.c}").o; cc "$s" -o "$o"; objects+=("$o"); done
  rm -f "$prefix/lib/lib$name.a"; llvm-ar rcs "$prefix/lib/lib$name.a" "${objects[@]}"
}
# A program's own dlopen of these libraries is answered by ../opened.c, whose tables are what the archives define. The
# Wayland and keyboard libraries it names go into the archive too: a loader's program names none of them on its link line.
window_libraries="wayland-client wayland-cursor wayland-egl xkbcommon"
names () { # names <macro> <prefix> <archive or object>...: #define <macro>(X) X(name)... for the functions with that prefix
  local macro=$1 start=$2 found=; shift 2
  [ $# = 0 ] || found=$(llvm-nm --defined-only --extern-only "$@" | awk -v p="^$start" 'NF > 1 && $(NF-1) == "T" && $NF ~ p { print $NF }' | sort -u)
  printf '#define %s(X)' "$macro"; [ -z "$found" ] || printf ' X(%s)' $found; printf '\n'
}
have () { [ ! -f "$prefix/lib/lib$1.a" ] || echo "$prefix/lib/lib$1.a"; }
opened () { # opened <library> <EGL objects>...: opened.o with its tables, and the window libraries, added to lib<library>.a
  local library=$1 one; shift
  { names OPENED_EGL egl "$@"; names OPENED_GLES gl $(have GLESv2); names OPENED_WL_CLIENT wl_ $(have wayland-client)
    names OPENED_WL_CURSOR wl_cursor $(have wayland-cursor); names OPENED_WL_EGL wl_egl $(have wayland-egl)
    names OPENED_XKB xkb_ $(have xkbcommon); } > "$out/opened-names.h"
  cc "$here/../opened.c" -o "$out/opened.o"; llvm-ar rs "$prefix/lib/lib$library.a" "$out/opened.o"
  for one in $window_libraries; do
    [ -f "$prefix/lib/lib$one.a" ] || continue
    mkdir -p "$out/parts/$library/$one"; (cd "$out/parts/$library/$one" && llvm-ar x "$prefix/lib/lib$one.a")
  done
  [ ! -d "$out/parts/$library" ] || find "$out/parts/$library" -type f | sort | xargs llvm-ar qs "$prefix/lib/lib$library.a"
}
# ORIVON_DESKTOP=<gl4es objects folder>: instead, one libGL of all of it, the ES calls renamed (libs/gl4es.sh).
if [ -n "${ORIVON_DESKTOP:-}" ]; then
  sed -n 's/^PROC (\(gl[A-Za-z0-9_]*\))$/#define \1 orivon_es_\1/p' "$here/gen/procs.h" > "$out/rename.h"
  echo '#define glEGLImageTargetTexture2DOES orivon_es_glEGLImageTargetTexture2DOES' >> "$out/rename.h"
  cc () { wasixcc -c -O2 -ffunction-sections -DORIVON_DESKTOP_GL -include "$out/rename.h" -I"$here/include" -I"$here" -I"$here/.." -I"$out" -I"$out/wayland" "$@"; }
  build GL "$here"/{core,state,draw,data,objects,textures,query,shaders,kept}.c "$here/gen/calls.c" "$here/../ring_client.c" ${ORIVON_RING_LINK:-"$here/../ring_unix.c"} \
    "$here"/egl-{display,config,context,surface,wayland,ext}.c "$out/orivon-frames-v1.c"
  wasixcc -c -O2 -I"$here/include" -I"$ORIVON_GL4ES/include" "$here/libgl.c" -o "$out/libgl.o"
  find "$ORIVON_DESKTOP" -name '*.o' -exec llvm-ar qs "$prefix/lib/libGL.a" {} +
  llvm-ar rs "$prefix/lib/libGL.a" "$out/libgl.o"
  opened GL "$out"/GL-egl-*.o
  # Naming EGL and ES again after itself puts libGL before them whatever a program asks for first: pkg-config keeps
  # the last of a name said twice, and a link that meets libEGL first takes every symbol of libGL a second time.
  mkdir -p "$prefix/include/GL"; cp "$ORIVON_GL4ES"/include/GL/{gl,glext,glu}.h "$prefix/include/GL/"
  cp -r "$here/include/EGL" "$here/include/KHR" "$prefix/include/"
  printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: gl\nDescription: OpenGL 2.1 (gl4es) with its EGL, over the display of orivon-sdk. Link it before any other GL library.\nVersion: 2.1\nRequires.private: wayland-client\nLibs: -L${libdir} -lGL -lEGL -lGLESv2\nCflags: -I${includedir}\n' > "$prefix/lib/pkgconfig/gl.pc"
  exit 0
fi
build GLESv2 "$here"/{core,state,draw,data,objects,textures,query,shaders,kept}.c "$here/gen/calls.c" "$here/../ring_client.c" ${ORIVON_RING_LINK:-"$here/../ring_unix.c"}
build EGL "$here"/egl-{display,config,context,surface,wayland,ext}.c "$out/orivon-frames-v1.c"
build wayland-egl "$here/wayland-egl.c"
opened EGL "$out"/EGL-egl-*.o
cp -r "$here/include/GLES2" "$here/include/GLES3" "$here/include/EGL" "$here/include/KHR" "$prefix/include/"
cp "$here/include/wayland-egl-backend.h" "$out/wayland/wayland-egl.h" "$out/wayland/wayland-egl-core.h" "$prefix/include/"
pc () { # pc <file> <name> <version> <libs> <private requirements>
  printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: %s\nDescription: %s over the display of orivon-sdk\nVersion: %s\nRequires.private: %s\nLibs: -L${libdir} %s\nCflags: -I${includedir}\n' \
    "$2" "$2" "$3" "$5" "$4" > "$prefix/lib/pkgconfig/$1.pc"
}
pc glesv2 glesv2 3.0 -lGLESv2 ''
pc egl egl 1.5 '-lEGL -lGLESv2' 'wayland-client'
pc wayland-egl wayland-egl 18.1.0 -lwayland-egl 'wayland-client'
