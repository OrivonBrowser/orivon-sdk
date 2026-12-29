#!/bin/bash
# babl 0.1.114, the pixel formats of GEGL and GIMP. LGPL-3.0-or-later. Its extensions are modules loaded at run time, which a
# static program has none of: the conversions of the core do the work, more slowly.
NAME=babl V=0.1.114 URL=https://codeload.github.com/GNOME/babl/tar.gz/refs/tags/BABL_0_1_114 FILE=babl-0.1.114.tar.gz
SUM=d9ebc3a9544d7be09077cf9fe45252710fd7934bac33440ad7c1ebbb6fe41835
. "$(dirname "$0")/common.sh"
OPTS="-Dwith-docs=false -Denable-gir=false -Denable-vapi=false"
# A tag's archive has no git-version.h, which a release tarball ships.
fetch_step () { source_tree "$(tree_of)" && { [ -f "$(tree_of)/git-version.h" ] || sed "s/@VCS_TAG@/$V/" "$(tree_of)/git-version.h.in" > "$(tree_of)/git-version.h"; }; }
linux () { meson_linux_build $OPTS; }
# The extensions fail to link (they are modules) and meson will not install without them: the library is installed by hand.
install_library () {
  local dir headers; dir=$(wdir)
  [ -f "$dir/build/babl/libbabl-0.1.a" ] || return 1
  headers=$DEPS/include/babl-0.1/babl
  mkdir -p "$headers" "$DEPS/lib/pkgconfig"
  cp "$dir"/src/babl/{babl.h,babl-types.h,babl-macros.h} "$dir/build/babl/babl-version.h" "$headers/" &&
    cp "$dir/build/babl/libbabl-0.1.a" "$DEPS/lib/" && cp "$dir/build/meson-private/babl-0.1.pc" "$DEPS/lib/pkgconfig/" &&
    sed -i 's|^prefix=.*|prefix=${pcfiledir}/../..|' "$DEPS/lib/pkgconfig/babl-0.1.pc" && built
}
# The extensions, among them the CIE colour spaces, without which GIMP does not start: each is an archive whose `init` has a
# name of its own, and babl-ext.h names them for a program to call (programs/gimp/gegl-ops.c).
archive_extensions () {
  local dir d name o cmd list=; dir=$(wdir); wasm_env_file; : > "$dir/ext.log"
  for d in "$dir"/build/extensions/*.so.p; do
    name=${d##*/}; name=${name%.so.p}; name=${name//-/_}
    case $name in sse* | avx*) continue ;; esac
    for o in "$d"/*.o; do
      o=${o#"$dir"/build/}
      cmd=$(cd "$dir/build" && ninja -t commands "$o" | tail -n 1)
      in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && ${cmd/ -c / -Dinit=babl_ext_init_$name -Ddestroy=babl_ext_destroy_$name -c }" >> "$dir/ext.log" 2>&1 || { first_errors "$dir/ext.log"; return 1; }
    done
    llvm-nm --defined-only "$d"/*.o | grep -qw "babl_ext_init_$name" || continue
    rm -f "$DEPS/lib/libbabl-ext-$name.a"; llvm-ar qcs "$DEPS/lib/libbabl-ext-$name.a" "$d"/*.o || return 1
    list="$list X ($name)"
  done
  echo "#define BABL_EXTENSIONS(X)$list" > "$DEPS/include/babl-ext.h"
}
wasm () { need wasm lcms2 && { meson_wasm_build $OPTS || install_library; } && archive_extensions; }
test_linux () { meson_tests linux; }
test_host () { meson_tests wasm; }
run_recipe "$@"
