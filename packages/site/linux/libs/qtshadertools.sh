#!/bin/bash
# Qt Shader Tools 6.8 (GPL-3.0 or commercial): built for this computer only. Its program qsb compiles Qt Quick's own
# shaders while Qt is built, and a program's in qt_add_shaders; nothing of it is linked into a program.
# The wasm step adds only the package a program finds, qt/shadertools/.
# qtshadertools.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtshadertools 642ad7a196bec3a8007022aec9a0e2425f46428e77ae6784e207140e43932017; }
linux () { fetch_source; native qtshadertools; }
wasm () { mkdir -p "$DEPS/eh/lib/cmake/Qt6ShaderTools" && cp "$RECIPES"/qt/shadertools/*.cmake "$DEPS/eh/lib/cmake/Qt6ShaderTools/"; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
