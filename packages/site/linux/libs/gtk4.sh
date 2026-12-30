#!/bin/bash
# GTK 4.16.12 with the Wayland backend, its demos and its test suite. The renderers are Cairo and OpenGL ES; GTK_VULKAN=enabled
# adds GTK's Vulkan one (gpu/vk; needs glslc on this machine).
NAME=gtk4 V=4.16.12 URL=https://codeload.github.com/GNOME/gtk/tar.gz/refs/tags/4.16.12 FILE=gtk-4.16.12.tar.gz
SUM=960a2e680ccb136abf0393c60e17969e423108fdae0c2ef211daa20ee77531d8
. "$(dirname "$0")/common.sh"
. "$LIBS/../tests/gtk/suites.sh"
. "$LIBS/exports/egl.sh"
OPTS="-Dx11-backend=false -Dbroadway-backend=false -Dwin32-backend=false -Dmacos-backend=false -Dmedia-gstreamer=disabled -Dvulkan=${GTK_VULKAN:-disabled} -Dprint-cups=disabled -Dintrospection=disabled -Dbuild-demos=${GTK_DEMOS:-true} -Dbuild-examples=false -Dbuild-tests=false -Dbuild-testsuite=true"
linux () { meson_linux_build $OPTS; }
# GTK declares a shared library, which a program built for fork() cannot link: the objects of its parts are joined into a
# static one, linked so that the members that register resources from a constructor stay in.
install_static () {
  local dir so=gtk/libgtk-4.so.1.1600.12; dir=$(wdir)
  [ -f "$dir/build/gtk/libgtk.a" ] || return 1
  : > "$dir/build/$so"
  # What did not link (tools and modules that would load the shared file) stands in empty, and is removed after the install.
  local missing; missing=$(cd "$dir/build" && python3 -I -c 'import json,os
for t in json.load(open("meson-info/intro-targets.json")):
    for f in t["filename"] if t.get("installed") else []:
        if not os.path.exists(f): os.makedirs(os.path.dirname(f), exist_ok=True); open(f, "a").close(); print(os.path.relpath(f))
'); ln -sf libgtk-4.so.1.1600.12 "$dir/build/gtk/libgtk-4.so.1"; ln -sf libgtk-4.so.1 "$dir/build/gtk/libgtk-4.so"; own "$dir/build"
  in_wasm "$dir" "meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" || return 1
  rm -f "$dir"/stage/usr/lib/libgtk-4.so*; find "$dir/stage" -name 'libprintbackend*' -delete
  for t in $missing; do find "$dir/stage" -name "$(basename "$t")" -delete; done
  local objects; objects=$(cd "$dir/build" && for a in gtk/libgtk.a gtk/css/libgtk_css.a gdk/libgdk.a gsk/libgsk.a gdk/wayland/cursor/libwayland+cursor.a gsk/libgsk_f16c.a; do [ ! -f "$a" ] || llvm-ar t "$a"; done; find gtk/libgtk-4.so.1.1600.12.p -name '*.o' 2> /dev/null)
  (cd "$dir/build" && llvm-ar rcs "$dir/stage/usr/lib/libgtk-4.a" $objects) && cp "$dir/stage/usr/lib/libgtk-4.a" "$dir/build/gtk/" && install_stage "$dir/stage" &&
    sed -i -e 's/^Requires: /Requires: cairo-script-interpreter, epoxy, '"$([ "${GTK_VULKAN:-disabled}" = disabled ] || echo 'vulkan, ')"' fribidi, gio-unix-2.0, wayland-client, wayland-egl, wayland-cursor, xkbcommon, pangoft2, fontconfig, harfbuzz, harfbuzz-subset, libtiff-4, libpng16, libjpeg, /' -e 's| -lgtk-4| -Wl,-u,_gtk_get_resource,-u,_gdk_get_resource,-u,_gsk_get_resource -lgtk-4|' "$DEPS"/lib/pkgconfig/gtk4*.pc && built
}
# A shared libgtk hides its private names; in a static one a program that has a name of its own for one (gtk4-demo does) wins.
# The demos find their signal handlers by name, as GtkBuilder does in any program: their tables are linked in.
demo_handlers () {
  [ "${GTK_DEMOS:-true}" = true ] || return 0
  local demo ui; . "$LIBS/exports/relink.sh"
  for demo in widget-factory/gtk4-widget-factory gtk-demo/gtk4-demo; do
    ui=$(cd "$(tree_of)" && ls demos/"${demo%/*}"/*.ui)
    RELINK_EXTRA='-Wl,--allow-multiple-definition \$(pkg-config --static --libs gtk4 wayland-egl)' RELINK_SUBST='s| gtk/libgtk-4\.so[^ ]*| gtk/libgtk-4.a|g' relink_with_dlsyms "demos/$demo" $ui gtk/libgtk-4.a || return 1
  done
}
# GTK asks for libdrm on Linux and takes the format numbers from its headers. The processor check of F16C is x86's alone.
vulkan_libraries () {
  [ "${GTK_VULKAN:-disabled}" = disabled ] || { need wasm vulkan-headers && { [ -f "$DEPS/lib/libvulkan.a" ] || bash "$LIBS/../gpu/vk/build.sh" "$KIND" "$DEPS"; }; }
}
wasm () { need wasm glib cairo pango fribidi harfbuzz gdk-pixbuf librsvg graphene libepoxy libpng tiff libjpeg-turbo xkbcommon wayland wayland-protocols fontconfig libdrm && egl_libraries && vulkan_libraries && { meson_wasm_build $OPTS -Df16c=disabled -Dbuild-testsuite=false || install_static; } && demo_handlers; }
test_linux () { weston_tests; }
test_host () { meson_tests wasm; }
fetch_step () { meson_fetch && without_export_names "$(tree_of)"; }
run_recipe "$@"
