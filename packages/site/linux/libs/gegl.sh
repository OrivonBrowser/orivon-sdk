#!/bin/bash
# GEGL 0.4.62, the image operations of GIMP. LGPL-3.0-or-later (operations in common-gpl3+: GPL-3.0-or-later). Its operations are
# modules loaded at run time; a static program loads none, so each bundle is an archive here and a program registers it
# (programs/gimp/gegl-ops.c). Linux builds it as its project does.
NAME=gegl V=0.4.62 URL=https://codeload.github.com/GNOME/gegl/tar.gz/refs/tags/GEGL_0_4_62 FILE=gegl-0.4.62.tar.gz
SUM=f7cbe31eb61611ec513f950a3b560dcdc2f0f20f39bc5280e787680c27460d3d
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)" && { [ -f "$(tree_of)/git-version.h" ] || [ ! -f "$(tree_of)/git-version.h.in" ] || sed "s/@VCS_TAG@/$V/" "$(tree_of)/git-version.h.in" > "$(tree_of)/git-version.h"; }; }
OPTS="-Dintrospection=false -Ddocs=false -Dgtk-doc=false -Dworkshop=false -Dgraphviz=disabled -Djasper=disabled -Dlensfun=disabled -Dlibav=disabled -Dlibraw=disabled -Dlibspiro=disabled -Dlibv4l=disabled -Dlibv4l2=disabled -Dlua=disabled -Dmrg=disabled -Dmaxflow=disabled -Dopenexr=disabled -Dopenmp=disabled -Dpoppler=disabled -Dpygobject=disabled -Dsdl2=disabled -Dumfpack=disabled -Dgexiv2=disabled -Dwebp=disabled -Dlibrsvg=disabled -Dlibtiff=disabled -Dgdk-pixbuf=disabled -Dpango=disabled"
linux () { need linux babl && meson_linux_build $OPTS; }
# The bundles fail to link as modules and meson will not install without them: the library is installed by hand, and each
# bundle's objects are put into an archive whose registering function has a name of its own.
GEGL_EXTRAS="libs/npd/libgegl-npd-0.4.a libs/rgbe/librgbe.a libs/ctx/libgegl_ctx.a seamless-clone/libgegl-sc-0.4.a subprojects/libnsgif/libnsgif.a \
  subprojects/poly2tri-c/poly2tri-c/p2t/libp2tc.a subprojects/poly2tri-c/poly2tri-c/refine/libp2tc_refine.a \
  subprojects/poly2tri-c/poly2tri-c/render/libp2tc_render.a"
install_library () {
  local dir inc; dir=$(wdir); inc=$DEPS/include/gegl-0.4
  [ -f "$dir/build/gegl/libgegl-0.4.a" ] || return 1
  mkdir -p "$inc" "$DEPS/lib/pkgconfig"
  # The headers go where its own install would put them.
  meson introspect "$dir/build" --installed | python3 -I -c 'import filecmp, json, os, shutil, sys
for src, to in json.load(sys.stdin).items():
    if "/include/" in to and os.path.isfile(src):
        out = sys.argv[1] + to.split("/include", 1)[1]; os.makedirs(os.path.dirname(out), exist_ok=True); os.path.exists(out) and filecmp.cmp(src, out, shallow=False) or shutil.copy(src, out)' "$DEPS/include" || return 1
  cp "$dir/build/gegl/libgegl-0.4.a" "$DEPS/lib/" && cp "$dir/build/meson-private/gegl-0.4.pc" "$DEPS/lib/pkgconfig/" &&
    sed -i 's|^prefix=.*|prefix=${pcfiledir}/../..|' "$DEPS/lib/pkgconfig/gegl-0.4.pc" && archive_operations && built
}
# libgegl-ops-<bundle>.a for each bundle, and gegl-ops.h naming them: a static program registers them itself.
archive_operations () {
  local dir d name o cmd list=; dir=$(wdir); wasm_env_file; : > "$dir/ops.log"; rm -f "$DEPS"/lib/libgegl-ops-*.a
  for d in "$dir"/build/operations/*/*.so.p; do
    name=${d##*/}; name=${name%.so.p}; name=${name#gegl-}; name=${name//-/_}
    o=$(for f in "$d"/*.o; do llvm-nm --defined-only "$f" | grep -qwE "gegl_module_register|gegl_register_$name" && echo "${f#"$dir"/build/}"; done | head -n 1)
    [ -n "$o" ] || continue
    cmd=$(cd "$dir/build" && ninja -t commands "$o" | tail -n 1)
    in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && ${cmd/ -c / -Dgegl_module_register=gegl_register_$name -Dgegl_module_query=gegl_query_$name -c }" >> "$dir/ops.log" 2>&1 &&
      llvm-ar rcs "$DEPS/lib/libgegl-ops-$name.a" "$d"/*.o || { first_errors "$dir/ops.log"; return 1; }
    list="$list X ($name)"
  done
  mkdir -p "$DEPS/include"; echo "#define GEGL_BUNDLES(X)$list" > "$DEPS/include/gegl-ops.h"
  # The libraries the operations stand on are not installed, and meson keeps them as thin archives of the build tree.
  for name in $GEGL_EXTRAS; do
    rm -f "$DEPS/lib/${name##*/}"; llvm-ar qcs "$DEPS/lib/${name##*/}" "$dir/build/$name.p/"*.o || return 1
  done
}
wasm () { need wasm babl json-glib glib lcms2 cairo && need linux babl && { meson_wasm_build $OPTS || install_library; }; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
