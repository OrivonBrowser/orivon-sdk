#!/bin/bash
# imgui.sh: Dear ImGui 1.91.9's example_sdl2_vulkan, unmodified, for the tab ($O/wasm) and this computer ($O/out).
. "$(dirname "$0")/lib.sh"
get imgui ocornut/imgui refs/tags/v1.91.9 3872a5f90df78fced023c1945f4466b654fd74573370b77b17742149763a7a7c
kit fork
s=$S/imgui
src="$s/examples/example_sdl2_vulkan/main.cpp $s/imgui.cpp $s/imgui_demo.cpp $s/imgui_draw.cpp $s/imgui_tables.cpp $s/imgui_widgets.cpp $s/backends/imgui_impl_sdl2.cpp $s/backends/imgui_impl_vulkan.cpp"
I="-I$s -I$s/backends"
orivon-c++ -O2 -std=c++17 $I $(orivon-pkg-config --cflags sdl2 vulkan) $src $(orivon-pkg-config --static --libs sdl2 vulkan) -o "$O/wasm/imgui.wasm" 2> "$O/imgui.log" && echo "ok imgui.build" || echo "not ok imgui.build $(grep -m3 -E 'error|undefined' "$O/imgui.log" | tr '\n' ' ')"
g++ -O2 -std=c++17 $I $(PKG_CONFIG=pkg-config /usr/bin/pkg-config --cflags sdl2) $src $(/usr/bin/pkg-config --libs sdl2 vulkan) -o "$O/out/imgui" 2> "$O/imgui.native.log" && echo "ok imgui.linux-build" || echo "not ok imgui.linux-build $(grep -m3 error "$O/imgui.native.log")"
