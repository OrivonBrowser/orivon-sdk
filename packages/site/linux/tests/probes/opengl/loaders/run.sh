#!/bin/bash
# run.sh <out folder>: the probes of how programs find OpenGL, built for this computer and for a tab (ORIVON_BUILD, eh
# by default) with the sets `orivon-sdk linux env` gives. Each prints "ok <id>" or "not ok <id> <seen>".
#   load.c    a program's own dlopen of libGL, libEGL, libGLESv2, Wayland and xkbcommon (both gl and egl sets)
#   glad.c    glad 2's own loader (needs `pip install glad2`)
#   glfw.sh   GLFW 3.3's examples, built from its source
# Linux needs weston (load.c) and Mesa's surfaceless platform (glad.c). A tab needs Orivon: tests/orivon/open.mjs.
set -eu
here=$(cd "$(dirname "$0")" && pwd); site=$(cd "$here/../../../.." && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd)
export ORIVON_BUILD=${ORIVON_BUILD:-eh}
eval "$(node "$site/../../sdk/bin/orivon-sdk.js" linux env)"
[ -d "$out/glad" ] || glad --api gl:compatibility=2.1,egl=1.5,gles2=3.0 --out-path "$out/glad" c --loader
cd "$out"
pc () { orivon-pkg-config --cflags --libs "$@"; }
orivon-cc -O1 -DDESKTOP "$here/load.c" $(pc gl) -o load-gl.wasm
orivon-cc -O1 "$here/load.c" $(pc egl glesv2) -o load-es.wasm
orivon-cc -O1 -Iglad/include "$here/glad.c" glad/src/egl.c glad/src/gl.c $(pc gl) -o glad-gl.wasm
orivon-cc -O1 -DES -Iglad/include "$here/glad.c" glad/src/egl.c glad/src/gles2.c $(pc egl glesv2) -o glad-es.wasm
gcc -DDESKTOP "$here/load.c" -lEGL -lGL -ldl -o load-gl.linux
gcc "$here/load.c" -lEGL -lGLESv2 -ldl -o load-es.linux
gcc -Iglad/include "$here/glad.c" glad/src/egl.c glad/src/gl.c -ldl -o glad-gl.linux
gcc -DES -Iglad/include "$here/glad.c" glad/src/egl.c glad/src/gles2.c -ldl -o glad-es.linux
for name in load-gl load-es glad-gl glad-es; do
  bash "$site/tests/probes/run-one.sh" "$name.wasm" --out "$name" --size 400x300
  grep '^not ok' "$name/output.txt" && echo "FAIL $name" || echo "$name: $(grep -c '^ok' "$name/output.txt") ok"
done
