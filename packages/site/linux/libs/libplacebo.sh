#!/bin/bash
# libplacebo 6.338.2: the colour and shader code mpv stands on. LGPL-2.1-or-later. No graphics backend of its own here.
NAME=libplacebo V=6.338.2 URL=http://archive.ubuntu.com/ubuntu/pool/universe/libp/libplacebo/libplacebo_6.338.2.orig.tar.xz FILE=libplacebo-6.338.2.tar.xz
SUM=15e30f2fdce41ac1cd6475763dbf6a6011126bc7a4f901b1dcfaa4582b01ec30
. "$(dirname "$0")/common.sh"
# Its stubs include the Vulkan headers even with no Vulkan. The shader preprocessor the build runs needs Jinja, which the archive leaves to submodules.
fetch_step () {
  meson_fetch || return 1
  local third; third=$(tree_of)/3rdparty
  [ -f "$third/jinja/src/jinja2/__init__.py" ] && return 0
  get http://archive.ubuntu.com/ubuntu/pool/main/j/jinja2/jinja2_3.1.2.orig.tar.gz 31351a702a408a9e7595a8fc6150fc3f43bb6bf7e319770cbc0db9df9437e852 &&
    tar xf "$ARCHIVE" --strip-components=1 -C "$third/jinja" &&
    get http://archive.ubuntu.com/ubuntu/pool/main/m/markupsafe/markupsafe_2.1.5.orig.tar.gz d283d37a890ba4c1ae73ffadf8046435c76e7bc2247bbb63c00bd1a709c6544b &&
    tar xf "$ARCHIVE" --strip-components=1 -C "$third/markupsafe" &&
    get https://codeload.github.com/KhronosGroup/Vulkan-Headers/tar.gz/refs/tags/v1.3.275 7161da645dbd33fd4ea61eec08e0d77389a640010acbf4afc00234f84df9b314 vulkan-headers.tar.gz &&
    tar xf "$ARCHIVE" --strip-components=2 -C "$(tree_of)/src/include" --wildcards '*/include/vulkan' '*/include/vk_video' 
}
OPTS="-Dopengl=disabled -Dvulkan=disabled -Dglslang=disabled -Dshaderc=disabled -Dlcms=disabled -Ddovi=disabled -Dlibdovi=disabled -Ddemos=false -Dtests=false -Dunwind=disabled -Dxxhash=disabled"
# One part is C++, which the .pc file does not say: whoever links the static library with a C driver needs the runtime.
cxx_runtime () { sed -i "s/^Libs: .*/& $2/" "$1/lib/pkgconfig/libplacebo.pc"; }
linux () { meson_linux_build $OPTS -Ddefault_library=static && cxx_runtime "$LDEPS" -lstdc++; }
wasm () { meson_wasm_build $OPTS && cxx_runtime "$DEPS" "-lc++ -lc++abi"; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
