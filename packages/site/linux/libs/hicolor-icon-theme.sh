#!/bin/bash
# hicolor-icon-theme 0.18: the folders every icon theme falls back to.
NAME=hicolor-icon-theme V=0.18 URL=http://archive.ubuntu.com/ubuntu/pool/main/h/hicolor-icon-theme/hicolor-icon-theme_0.18.orig.tar.xz FILE=hicolor-icon-theme-0.18.tar.xz
SUM=db0e50a80aa3bf64bb45cbca5cf9f75efd9348cf2ac690b907435238c3cf81d7
. "$(dirname "$0")/common.sh"
linux () { meson_linux_build; }
wasm () { meson_data_build; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
