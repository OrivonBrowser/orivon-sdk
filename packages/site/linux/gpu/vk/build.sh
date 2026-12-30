#!/bin/bash
# build.sh <fork|eh> <prefix>: libvulkan.a and vulkan.pc, built with wasixcc (scripts/env.sh of the C library
# sourced). <prefix> holds the Vulkan headers (libs/vulkan-headers.sh) and libwayland (libs/wayland.sh);
# WAYLAND_INCLUDE names libwayland's headers where they are elsewhere. NO_WAYLAND=1 leaves the windows out.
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
mkdir -p "$prefix/lib/pkgconfig" "$prefix/include" "$out/include/wayland"
cp -r "$prefix/include/vulkan" "$prefix/include/vk_video" "$out/include/"
sources="instance formats device descriptor absent pipeline command transfer render query sync access loader link stream linear opened aliasing"
if [ -z "${NO_WAYLAND:-}" ]; then
  wayland=${WAYLAND_INCLUDE:-$prefix/include}
  for f in wayland-client.h wayland-client-core.h wayland-client-protocol.h wayland-util.h wayland-version.h; do cp "$wayland/$f" "$out/include/wayland/"; done
  wayland-scanner client-header "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1-client.h"
  wayland-scanner private-code "$here/../../protocols/orivon-frames-v1.xml" "$out/orivon-frames-v1.c"
  sources="$sources wsi"
fi
list=(); for s in $sources; do list+=("$here/$s.c"); done
python3 "$here/gen-procs.py" "$out/include/vulkan/vulkan_core.h" "$out/procs.gen.h" "${list[@]}"
# The ring's code is also in libGLESv2, which a program may link beside this: this copy has names of its own.
own=(); for n in open close begin end wait unlock reply conn direct dead throttle link_open link_send link_alive link_close take_error ask_errors; do own+=("-Dorivon_ring_$n=ovk_shared_ring_$n"); done
cc () { wasixcc -c -O2 "${own[@]}" -I"$here/.." -Wall -Wextra -Wno-unused-parameter -Wno-missing-field-initializers -ffunction-sections -fvisibility=hidden \
  -I"$here" -I"$out" -I"$out/include" -I"$out/include/wayland" "$@"; }
# The frames protocol's table is also in libEGL, which a program may link beside this: here it is a weak one.
objects=()
for s in "${list[@]}" "$here/../ring_client.c" "${ORIVON_RING_LINK:-$here/../ring_unix.c}"; do
  o=$out/vk-$(basename "${s%.c}").o; case $s in */access.c) cc "$s" -msimd128 -O3 -o "$o" ;; *) cc "$s" -o "$o" ;; esac; objects+=("$o")
done
if [ -z "${NO_WAYLAND:-}" ]; then
  sed -i 's/^WL_PRIVATE const struct wl_interface orivon_frames_v1_interface/__attribute__((weak)) &/; s/^WL_EXPORT const struct wl_interface orivon_frames_v1_interface/__attribute__((weak)) &/' "$out/orivon-frames-v1.c"
  cc "$out/orivon-frames-v1.c" -o "$out/vk-frames.o"; objects+=("$out/vk-frames.o")
fi
rm -f "$prefix/lib/libvulkan.a"; llvm-ar rcs "$prefix/lib/libvulkan.a" "${objects[@]}"
[ -n "${ORIVON_RING_LINK:-}" ] || printf 'prefix=${pcfiledir}/../..\nlibdir=${prefix}/lib\nincludedir=${prefix}/include\n\nName: vulkan\nDescription: Vulkan over WebGPU, for the display of orivon-sdk\nVersion: 1.1.0\nRequires: %s\nLibs: -L${libdir} -lvulkan -Wl,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose,-u,dlclose\nCflags: -I${includedir}\n' "$([ -n "${NO_WAYLAND:-}" ] || echo wayland-client)" > "$prefix/lib/pkgconfig/vulkan.pc"
