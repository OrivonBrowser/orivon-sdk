#!/bin/bash
# Little CMS 2.16, colour management, for GIMP and Inkscape. MIT. Its own tests run on both.
NAME=lcms2 V=2.16 URL=https://codeload.github.com/mm2/Little-CMS/tar.gz/refs/tags/lcms2.16 FILE=lcms2-2.16.tar.gz
SUM=cb4bf968aa66e3d5d16d1f094a99595966d4330cbd6be46c66129f2747ad2b0d
. "$(dirname "$0")/common.sh"
linux () { meson_linux_build; }
wasm () { meson_wasm_build; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
