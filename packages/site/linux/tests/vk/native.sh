#!/bin/bash
# native.sh: builds the driver for this machine around submits.c and surface.c and runs both. Needs gcc, the Vulkan headers and
# libwayland's development files; C_LIBRARY names the C library's tree, whose sandbox the programs run in.
set -eu
here=$(cd "$(dirname "$0")" && pwd); vk=$here/../../gpu/vk; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
wayland-scanner client-header "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1-client.h"
wayland-scanner private-code "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1.c"
sources=(); for s in instance formats device descriptor pipeline command transfer render query sync access link stream linear; do sources+=("$vk/$s.c"); done
build () { # build <name> <more sources and libraries>
  local name=$1; shift
  gcc -g -O1 -fsanitize=address,undefined -fno-sanitize=alignment -w -I"$here/native" -I"$out" -I"$vk" -I"$vk/.." \
    -D'__builtin_wasm_memory_atomic_wait32(a,b,c)=ovk_test_wait(a,b,c)' -include "$here/native/wait.h" "$here/$name.c" "${sources[@]}" "$@" -lpthread -o "$out/$name"
}
build submits
build surface "$vk/wsi.c" "$out/orivon-frames-v1.c" -lwayland-client -lwayland-server
chmod -R a+rwX "$out"; [ "$(id -u)" != 0 ] || chown -R orv "$out"
rc=0
for t in submits surface; do (cd "${C_LIBRARY:?}" && TEST_ENV="ASAN_OPTIONS=detect_leaks=0" timeout -k 5 60 bash libc/test.sh --run "$out" "./$t") || { echo "FAIL $t ended with $?"; rc=1; }; done
exit $rc
