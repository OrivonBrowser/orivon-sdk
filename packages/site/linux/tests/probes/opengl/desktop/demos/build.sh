#!/bin/bash
# build.sh <mesa-demos folder> <out> [dir/name...]: the GLUT programs of mesa-demos 9.0.0 (Ubuntu's archive), from their
# unmodified source, with capture.c, for this computer (freeglut, Mesa) and for a tab (the released kit and libgl set).
# Needs SDK, and on this computer freeglut3-dev, libglu1-mesa-dev.
set -u
here=$(cd "$(dirname "$0")" && pwd); demos=$1; out=$2; shift 2
mkdir -p "$out/linux" "$out/tab"
eval "$(ORIVON_BUILD=eh node "${SDK:?}" linux env)"
[ -n "${LIBGL_PREFIX:-}" ] && export ORIVON_PKG_CONFIG_LIBDIR="$LIBGL_PREFIX/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR"
libs="${LIBGL_PREFIX:+-L$LIBGL_PREFIX/lib} $(orivon-pkg-config --static --cflags --libs glut glu gl) -lunwind"
incl="-I$demos/src/util -I$demos/src/glad/include"
for name in "$@"; do
  src=$demos/src/$name.c; flat=${name//\//_}; extra=
  for u in readtex showbuffer shaderutil matrix; do grep -q "\"$u.h\"\|<$u.h>" "$src" && extra="$extra $demos/src/util/$u.c"; done
  grep -q 'glad/' "$src" && extra="$extra $demos/src/glad/src/glad.c"
  # shellcheck disable=SC2086
  gcc -O1 $incl "$src" $extra "$here/capture.c" -Wl,--wrap=glutSwapBuffers -Wl,--wrap=glFlush -Wl,--wrap=glutCreateWindow -o "$out/linux/$flat" -lglut -lGLU -lGL -lm > "$out/linux/$flat.log" 2>&1 || { echo "nolinux $name"; continue; }
  # shellcheck disable=SC2086
  orivon-cc -O1 $incl "$src" $extra "$here/capture.c" -Wl,--wrap=glutSwapBuffers -Wl,--wrap=glFlush -Wl,--wrap=glutCreateWindow $libs -lm -o "$out/tab/$flat.wasm" > "$out/tab/$flat.log" 2>&1 || { echo "nobuild $name $(grep -m1 -oE '(undefined symbol|error)[: ].*' "$out/tab/$flat.log" | cut -c1-150)"; continue; }
  echo "built $name"
done
