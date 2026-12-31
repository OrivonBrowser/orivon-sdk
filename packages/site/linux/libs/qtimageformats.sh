#!/bin/bash
# Qt Image Formats 6.8 (LGPL-3.0): the picture plugins a shared Qt brings, WebP among them, which Qt Quick's Imagine style
# animates. WebP is the libwebp of this folder (libwebp.sh). qtimageformats.sh fetch|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtimageformats 3cf5aaf5086bb9ee71f66ac9313b0728d21383bc865f6016d57a300eee45aa0b; }
linux () { :; }
wasm () { fetch_source; cross qtimageformats -DFEATURE_webp=ON -DFEATURE_system_webp=ON -DFEATURE_tiff=OFF -DFEATURE_mng=OFF -DFEATURE_jasper=OFF; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
