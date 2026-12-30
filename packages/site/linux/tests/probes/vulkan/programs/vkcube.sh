#!/bin/bash
# vkcube.sh: vkcube and vkcubepp of Vulkan-Tools 1.3.275 with volk, unmodified, in $O/wasm, and for this computer in $O/out.
. "$(dirname "$0")/lib.sh"
V=vulkan-sdk-1.3.275.0
get vktools KhronosGroup/Vulkan-Tools refs/tags/$V a1c876a6c2882e365141942641a38e0a7bfa6684a7dcedbb0066a20c06625bd0
get volk zeux/volk refs/tags/$V b68d24e139190e49e5eafd72894f6e85c80472b8745bddc6ef91d6bf339df813
kit eh
w=$O/build-vkcube; mkdir -p "$w"; cd "$w"
x=$PROTO/stable/xdg-shell/xdg-shell.xml d=$PROTO/unstable/xdg-decoration/xdg-decoration-unstable-v1.xml
wayland-scanner client-header $x xdg-shell-client-header.h; wayland-scanner private-code $x xdg-shell-code.c
wayland-scanner client-header $d xdg-decoration-client-header.h; wayland-scanner private-code $d xdg-decoration-code.c
grep -hoE '^ *(extern )?PFN_vk[A-Za-z0-9]+ (vk[A-Za-z0-9]+);' "$S/volk/volk.h" | awk '{ sub(/;/, "", $NF); print "#define " $NF " volk_" $NF }' | sort -u > volk-names.h
cp "$L/programs/linked/vulkan-dlopen.c" .
I="-DVK_USE_PLATFORM_WAYLAND_KHR -DVK_NO_PROTOTYPES -I. -I$S/vktools/cube -I$S/volk"
W="-Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose -lvulkan -lwayland-client -lffi -lm"
orivon-cc -O2 -c vulkan-dlopen.c -o dl.o
for f in xdg-shell-code xdg-decoration-code; do orivon-cc -O2 -c $f.c -o $f.o; done
orivon-cc -O2 -include volk-names.h $I "$S/vktools/cube/cube.c" dl.o xdg-shell-code.o xdg-decoration-code.o $W -o "$O/wasm/vkcube.wasm"
echo "ok vkcube.build"
orivon-c++ -O2 -std=c++17 -include volk-names.h $I "$S/vktools/cube/cube.cpp" dl.o xdg-shell-code.o xdg-decoration-code.o $W -o "$O/wasm/vkcubepp.wasm" 2> cubepp.log && echo "ok vkcubepp.build" || { echo "not ok vkcubepp.build $(grep -m3 error cubepp.log | tr '\n' ' ')"; }
# The judge: the same sources for this computer.
for p in cube:vkcube:gcc cube.cpp:vkcubepp:g++; do
  IFS=: read -r src name cc <<< "$p"; [ $src = cube ] && src=cube.c
  for f in xdg-shell-code xdg-decoration-code; do gcc -O2 -c $f.c -o $f.linux.o; done
  $cc -O2 $I "$S/vktools/cube/$src" xdg-shell-code.linux.o xdg-decoration-code.linux.o -lwayland-client -ldl -lm -o "$O/out/$name" 2> native-$name.log && echo "ok $name.linux-build" || echo "not ok $name.linux-build"
done
