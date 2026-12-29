#!/bin/bash
# glfw.sh: GLFW 3.4 and its triangle-vulkan test, unmodified. GLFW opens libvulkan.so.1 itself, so the link flags of
# vulkan.pc are passed to CMake.
. "$(dirname "$0")/lib.sh"
get glfw glfw/glfw refs/tags/3.4 c038d34200234d071fae9345bc455e4a8f2f544ab60150765d7704e08f3dac01
kit fork
flags=$(orivon-pkg-config --static --libs vulkan wayland-client wayland-cursor wayland-egl xkbcommon)
cmake -S "$S/glfw" -B "$O/glfw-wasm" -G Ninja -DCMAKE_TOOLCHAIN_FILE="$ORIVON_KIT/share/orivon.cmake" -DORIVON_BUILD=fork -DGLFW_BUILD_X11=OFF -DGLFW_BUILD_DOCS=OFF -DCMAKE_SKIP_RPATH=ON -DCMAKE_C_STANDARD_LIBRARIES="$flags -lm" -DCMAKE_BUILD_TYPE=Release > "$O/glfw.cfg" 2>&1 &&
  ninja -C "$O/glfw-wasm" -j2 triangle-vulkan > "$O/glfw.make" 2>&1 && cp "$O/glfw-wasm/tests/triangle-vulkan" "$O/wasm/triangle-vulkan.wasm" && echo "ok glfw.build" || echo "not ok glfw.build $(grep -m3 -E 'error' "$O/glfw.make" "$O/glfw.cfg" | tr '\n' ' ' | cut -c1-600)"
env -u PKG_CONFIG cmake -S "$S/glfw" -B "$O/glfw-nat" -G Ninja -DGLFW_BUILD_X11=OFF -DGLFW_BUILD_DOCS=OFF > "$O/glfw-nat.cfg" 2>&1 && ninja -C "$O/glfw-nat" -j2 triangle-vulkan > "$O/glfw-nat.make" 2>&1 && cp "$O/glfw-nat/tests/triangle-vulkan" "$O/out/" && echo "ok glfw.linux-build" || echo "not ok glfw.linux-build"
