#!/bin/bash
# glmark2 2023.01, its Wayland OpenGL ES 2 flavour: a program the OpenGL libraries are judged with, not one a developer
# links. After wayland.sh and gpu/gl/build.sh into the same prefix. GPL-3.0: built from the fetched source, never copied.
NAME=glmark2 V=2023.01 URL=https://codeload.github.com/glmark2/glmark2/tar.gz/refs/tags/2023.01 FILE=glmark2-2023.01.tar.gz
SUM=8fece3fc323b643644a525be163dc4931a4189971eda1de8ad4c1712c5db3d67
. "$(dirname "$0")/common.sh"
# The program is taken from what is installed.
KEEP_PROGRAMS=yes
linux () { built linux; }
# GLMARK2_LINK: what else the link needs, space between, as `dlshim.o -lEGL -lGLESv2`; meson takes a list with commas.
wasm () { need wasm zlib libpng libjpeg-turbo wayland-protocols && meson_wasm_build -Dflavors=wayland-glesv2 -Ddata-path=/orivon/app/data ${GLMARK2_LINK:+"-Dcpp_link_args=${GLMARK2_LINK// /,}"}; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
