#!/bin/bash
# sascha-build.sh <samples...>: Sascha Willems' Vulkan samples at one commit, with glm and the assets, unmodified, for the tab
# ($O/sascha-wasm) and this computer ($O/sascha-nat).
. "$(dirname "$0")/lib.sh"
get sascha SaschaWillems/Vulkan f225e459c 6f7d3a85f41c2a92b6336b089ba6ce49ef78cd3fc5f0950b3e3ad2a38a83ece3
[ -f "$S/sascha/external/glm/glm/glm.hpp" ] || { get glm g-truc/glm 1.0.1 9f3174561fd26904b23f0db5e560971cbf9b3cbda0b280f04d5c379d03bf234c; mkdir -p "$S/sascha/external/glm"; cp -a "$S/glm/." "$S/sascha/external/glm/"; }
[ -f "$S/sascha/assets/README.md" ] || { get sascha-assets SaschaWillems/Vulkan-Assets refs/heads/main 0ca5cae883dcd3b188b492f87115dae42b1e1183ae3c08782cc7020253561639; mkdir -p "$S/sascha/assets"; cp -al "$S/sascha-assets/." "$S/sascha/assets/"; }
opt="-G Ninja -DCMAKE_BUILD_TYPE=Release -DUSE_WAYLAND_WSI=ON -DCMAKE_SKIP_RPATH=ON"
if [ ! -f "$O/sascha-nat/build.ninja" ]; then cmake -S "$S/sascha" -B "$O/sascha-nat" $opt > "$O/sascha-nat.cfg" 2>&1; fi
ninja -C "$O/sascha-nat" -j2 "$@" > "$O/sascha-nat.log" 2>&1 && echo "ok sascha.linux-build" || echo "not ok sascha.linux-build $(grep -m3 error "$O/sascha-nat.log" | tr '\n' ' ')"
(
  kit eh
  if [ ! -f "$O/sascha-wasm/build.ninja" ]; then
    cmake -S "$S/sascha" -B "$O/sascha-wasm" $opt -DCMAKE_TOOLCHAIN_FILE="$ORIVON_KIT/share/orivon.cmake" -DRESOURCE_INSTALL_DIR=/orivon/app \
      -DCMAKE_CXX_STANDARD_LIBRARIES="-lvulkan -lwayland-client -lffi" > "$O/sascha-wasm.cfg" 2>&1
  fi
  ninja -C "$O/sascha-wasm" -j2 "$@" > "$O/sascha-wasm.log" 2>&1 && echo "ok sascha.build" || echo "not ok sascha.build $(grep -m3 error "$O/sascha-wasm.log" | tr '\n' ' ')"
)
