#!/bin/bash
# Qt SVG 6.8 (LGPL-3.0). qtsvg.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtsvg c51028a823f9c2e6431c3ab213e1c8e7a49f955c78df36892de2710468d68060; }
linux () { fetch_source; native qtsvg; }
wasm () { fetch_source; cross qtsvg; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
