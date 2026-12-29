#!/bin/bash
# fold-plugins.sh <Qt prefix> <compile command>...: puts the Wayland plugins a window needs (the xdg-shell integration,
# the window decoration and the EGL buffer integration) inside the Wayland platform plugin's archive, with their
# import. A static program names only Qt's GUI modules, so CMake would link the platform plugin without them and the
# program would end with "No shell integration". <compile command> compiles a .cpp against that prefix (-c -o follow).
# Environment: AR and LD_R (a relocatable link), llvm-ar and wasm-ld by default.
set -eu
prefix=$1; shift
ar=${AR:-llvm-ar} ld_r=${LD_R:-wasm-ld -r}
platform=$prefix/plugins/platforms/libqwayland-generic.a
# Once: an install that follows puts the plugin back as it was built, and it is folded again.
$ar t "$platform" | grep -q qwaylandxdgshellintegration && exit 0
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
libs=("$prefix/plugins/wayland-shell-integration/libxdg-shell.a" "$prefix/plugins/wayland-decoration-client/libbradient.a")
plugins=(QWaylandXdgShellIntegrationPlugin QWaylandBradientDecorationPlugin)
if [ -f "$prefix/plugins/wayland-graphics-integration-client/libqt-plugin-wayland-egl.a" ]; then
  libs+=("$prefix/plugins/wayland-graphics-integration-client/libqt-plugin-wayland-egl.a" "$prefix/lib/libQt6WaylandEglClientHwIntegration.a")
  plugins+=(QWaylandEglClientBufferPlugin)
  # What that integration needs and no program's CMake would name.
  for l in "$prefix/lib/libQt6OpenGL.a" "$prefix/lib/libwayland-egl.a"; do [ ! -f "$l" ] || libs+=("$l"); done
fi
{ echo '#include <QtCore/qplugin.h>'; for p in "${plugins[@]}"; do echo "Q_IMPORT_PLUGIN($p)"; done; } > "$work/import.cpp"
"$@" -c "$work/import.cpp" -o "$work/import.o"
(cd "$work" && $ar x "$platform" main.cpp.o && $ld_r main.cpp.o import.o -o merged.o && mv merged.o main.cpp.o && $ar r "$platform" main.cpp.o)
for l in "${libs[@]}"; do $ar qLs "$platform" "$l"; done
