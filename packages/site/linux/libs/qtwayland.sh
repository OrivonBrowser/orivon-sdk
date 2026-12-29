#!/bin/bash
# Qt Wayland 6.8 (LGPL-3.0): the Wayland platform plugin, client only. Needs qtbase.sh and, for the second build,
# libwayland, xkbcommon and (with OpenGL) EGL installed in $DEPS/eh. qtwayland.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtwayland 58c969326d8ea3bd1771eeba17543c13b066c3157677ce4e08d80564a5145471; }
WL_OPTS="-DFEATURE_wayland_server=OFF"
# The include folders and definitions a plugin import is compiled with.
import_flags () { echo "-std=c++17 -DQT_STATICPLUGIN -I$1/include -I$1/include/QtCore"; }
linux () {
  fetch_source; native qtwayland $WL_OPTS
  sandbox "$OUT/qtwayland-linux" sh -c "AR='$(command -v llvm-ar)' LD_R='ld -r' bash '$RECIPES/qt/fold-plugins.sh' '$QT_HOST' c++ -fPIC $(import_flags "$QT_HOST")"
}
wasm () {
  fetch_source; cross qtwayland $WL_OPTS
  in_wasm "$OUT/qtwayland-wasm" "export WASIXCC_WASM_EXCEPTIONS=yes; bash '$RECIPES/qt/fold-plugins.sh' '$DEPS/eh' wasix++ $(import_flags "$DEPS/eh")"
}
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
