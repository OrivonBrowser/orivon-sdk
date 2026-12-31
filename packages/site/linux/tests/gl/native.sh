#!/bin/bash
# native.sh: builds the OpenGL ES library for this machine around native.c and window.c and runs both. C_LIBRARY names the C library's tree, whose
# sandbox the programs run in.
set -eu
here=$(cd "$(dirname "$0")" && pwd); gl=$here/../../gpu/gl; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
wayland-scanner client-header "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1-client.h"
wayland-scanner private-code "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1.c"
build () { # build <name> <more sources and libraries>
  local name=$1; shift
  gcc -g -O1 -fsanitize=${check:-address} -w -I"$gl/include" -I"$gl" -I"$gl/.." -I"$out" "$here/$name.c" "$gl"/{core,state,draw,data,objects,textures,query,shaders,kept}.c \
    "$gl/gen/calls.c" "$gl"/egl-{display,config,context,surface,ext}.c "$@" -lpthread -o "$out/$name${check:+-$check}"
}
build native "$here/nowayland.c"
build window "$gl"/{egl-wayland,wayland-egl}.c "$out/orivon-frames-v1.c" -lwayland-client -lwayland-server
build threads "$here/nowayland.c"
check=thread build threads "$here/nowayland.c"
chmod -R a+rwX "$out"; [ "$(id -u)" != 0 ] || chown -R orv "$out"
rc=0
for t in native window threads threads-thread; do (cd "${C_LIBRARY:?}" && TEST_ENV="ASAN_OPTIONS=detect_leaks=0" timeout -k 5 60 bash libc/test.sh --run "$out" "./$t") || { echo "FAIL $t ended with $?"; rc=1; }; done
exit $rc
