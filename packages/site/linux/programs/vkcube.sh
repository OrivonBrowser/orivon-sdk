#!/bin/bash
# vkcube of Vulkan-Tools 1.3.275 (Apache-2.0), with volk (MIT), which opens libvulkan.so.1 as on Linux.
PROGRAM=vkcube
. "$(dirname "$0")/common.sh"
V=vulkan-sdk-1.3.275.0
URL=https://codeload.github.com/KhronosGroup/Vulkan-Tools/tar.gz/refs/tags/$V SUM=a1c876a6c2882e365141942641a38e0a7bfa6684a7dcedbb0066a20c06625bd0
VOLK=https://codeload.github.com/zeux/volk/tar.gz/refs/tags/$V VOLK_SUM=b68d24e139190e49e5eafd72894f6e85c80472b8745bddc6ef91d6bf339df813
fetched () { fetch $URL $SUM vulkan-tools-1.3.275.0.tar.gz && fetch $VOLK $VOLK_SUM volk-1.3.275.0.tar.gz; }
# compile <dir> <cc> <protocols folder> <flags>: cube.c with the two window protocols it asks for.
compile () {
  cat > "$1/build.sh" <<END
set -e
p=$3; x=\$p/stable/xdg-shell/xdg-shell.xml d=\$p/unstable/xdg-decoration/xdg-decoration-unstable-v1.xml
wayland-scanner client-header \$x xdg-shell-client-header.h; wayland-scanner private-code \$x xdg-shell-code.c
wayland-scanner client-header \$d xdg-decoration-client-header.h; wayland-scanner private-code \$d xdg-decoration-code.c
$2 -O2 -DVK_USE_PLATFORM_WAYLAND_KHR -DVK_NO_PROTOTYPES -I. -Isrc/cube -Ivolk src/cube/cube.c xdg-shell-code.c xdg-decoration-code.c $4 -o vkcube
END
  own "$1"
}
linux () {
  fetched && build_tree vkcube-linux Vulkan-Tools-$V || return 1
  local dir=$OUT/vkcube-linux; cp -a "$OUT/src/volk-$V" "$dir/volk"
  compile "$dir" cc "$(pkg-config --variable=pkgdatadir wayland-protocols)" "-lwayland-client -lm -ldl"
  sandbox "$dir" sh -c "sh build.sh > make.log 2>&1" || first_errors "$dir/make.log"
}
wasm () {
  fetched && build_tree vkcube-wasm Vulkan-Tools-$V || return 1
  local dir=$OUT/vkcube-wasm; cp -a "$OUT/src/volk-$V" "$dir/volk"; cp "$PROGRAMS/linked/vulkan-dlopen.c" "$dir/"
  # volk's function pointers carry the names that the linked-in driver exports: cube.c's are renamed, its source is not.
  grep -hoE '^ *(extern )?PFN_vk[A-Za-z0-9]+ (vk[A-Za-z0-9]+);' "$dir/volk/volk.h" | awk '{ sub(/;/, "", $NF); print "#define " $NF " volk_" $NF }' | sort -u > "$dir/volk-names.h"
  wasixcc_objects="vulkan-dlopen.o"
  compile "$dir" "wasixcc -include volk-names.h" "$DEPS/share/wayland-protocols" "$wasixcc_objects -I$DEPS/include -L$DEPS/lib -Wl,-u,dlclose,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose -lvulkan -lwayland-client -lffi -lm"
  sed -i "s|^set -e|set -e\nwasixcc -O2 -I$DEPS/include -c vulkan-dlopen.c|" "$dir/build.sh"
  wasm_setup; in_wasm "$dir" "sh build.sh > make.log 2>&1" && put "$dir/vkcube" || first_errors "$dir/make.log"
}
data () { :; }
test_linux () { LINUX_PICTURE=$LINUX_PICTURE picture 5 "$OUT/vkcube-linux" "./vkcube --suppress_popups"; }
test_host () { echo "vkcube: it draws a window: tests/run/open.mjs runs it in a tab"; }
steps "$@"
