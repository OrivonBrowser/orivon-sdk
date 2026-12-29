#!/bin/bash
# fcft 3.1.8: font loading and glyph rasterising over FreeType, fontconfig, pixman and HarfBuzz. MIT (nanosvg: zlib). Its tests
# run on both.
NAME=fcft V=3.1.8 URL=http://archive.ubuntu.com/ubuntu/pool/universe/f/fcft/fcft_3.1.8.orig.tar.gz FILE=fcft-3.1.8.tar.gz
SUM=9a1e62394ddc3694d460d43574bc401543feea9659639069a508368edf18c825
. "$(dirname "$0")/common.sh"
OPTS="-Ddocs=disabled -Dgrapheme-shaping=enabled -Drun-shaping=enabled -Dsvg-backend=nanosvg -Dwerror=false"
linux () { need linux tllist utf8proc fontconfig harfbuzz && meson_linux_build $OPTS -Ddefault_library=static; }
wasm () { need wasm tllist utf8proc freetype fontconfig pixman harfbuzz && meson_wasm_build $OPTS; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
