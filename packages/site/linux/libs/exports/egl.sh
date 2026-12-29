# Sourced by the GTK recipes. libepoxy is linked with EGL and OpenGL ES, not opened at run time: the libraries of gpu/gl are
# built into the prefix, and epoxy.pc names them after itself.
egl_libraries () {
  [ -f "$DEPS/lib/libEGL.a" ] || bash "$LIBS/../gpu/gl/build.sh" "$KIND" "$DEPS" || return 1
  grep -q -- '-lEGL' "$DEPS/lib/pkgconfig/epoxy.pc" ||
    sed -i 's|^Libs: \(.*\) -lepoxy \(.*\)$|Libs: \1 -lepoxy -lEGL -lGLESv2 -lwayland-client -lffi \2|' "$DEPS/lib/pkgconfig/epoxy.pc"
  [ "$(id -u)" != 0 ] || chown -R orv "$DEPS/"
}
