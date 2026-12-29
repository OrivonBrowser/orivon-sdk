#!/bin/bash
# Qt Declarative 6.8 (LGPL-3.0): QML and Qt Quick. No JIT: QML runs in the interpreter, WebAssembly makes no code at run
# time. Needs qtshadertools.sh linux first. qtdeclarative.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtdeclarative 20ff342b47b05af7d42c2e105dd6488cf8f24e53adfbd74ec3bbf73564e9a00e; }
DECL_OPTS="-DFEATURE_qml_jit=OFF -DFEATURE_qml_debug=OFF -DFEATURE_qml_profiler=OFF"
linux () { fetch_source; native qtdeclarative $DECL_OPTS; }
wasm () { fetch_source; cross qtdeclarative $DECL_OPTS; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
