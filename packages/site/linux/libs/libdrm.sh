#!/bin/bash
# libdrm 2.4.125 (MIT): Xwayland includes its headers even with no graphics card behind it. Linux uses the system's.
NAME=libdrm V=2.4.125 URL=http://archive.ubuntu.com/ubuntu/pool/main/libd/libdrm/libdrm_2.4.125.orig.tar.xz FILE=libdrm-2.4.125.tar.xz
SUM=d4bae92797a50f81a93524762e0410a49cd84cfa0f997795bc0172ac8fb1d96a
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { meson_wasm_build -Dintel=disabled -Dradeon=disabled -Damdgpu=disabled -Dnouveau=disabled -Dvmwgfx=disabled -Dexynos=disabled -Dfreedreno=disabled -Domap=disabled -Dtegra=disabled -Detnaviv=disabled -Dvc4=disabled -Dtests=false -Dman-pages=disabled -Dvalgrind=disabled -Dudev=false -Dcairo-tests=disabled; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
