# Sourced by the recipes of GNOME programs, after libs/common.sh: `dist` puts the built program and what GTK reads beside it
# into $W/dist/<name>, as a site serves it (app.wasm, share/).
KEEP_PROGRAMS=yes   # what a program installs under usr/bin is what is served
dist_app () { # dist_app <binary under usr/bin>
  local stage; stage=$(wdir)/stage
  local out=$W/dist/$NAME
  mkdir -p "$out" && cp "$stage/usr/bin/$1" "$out/app.wasm" && ship "$out/app.wasm" || return 1
  bash "$(dirname "${BASH_SOURCE[0]}")/gtk-data.sh" "$DEPS" "$out/share" "$stage/usr/share"
}
# A program whose own resources hold SVG links librsvg's loader into gdk-pixbuf: called from its cross_file, after need librsvg.
svg_link () { # svg_link <meson cross file>
  local flags f list=''
  flags=$(PKG_CONFIG_LIBDIR="$DEPS/lib/pkgconfig:$DEPS/share/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig" pkg-config --static --libs pixbufloader-svg) || return 1
  for f in $flags; do list+="'$f', "; done
  sed -i "s|^c_link_args = \[|c_link_args = [$list|" "$1"
}
# The recipe's steps, and `dist` after them.
run_app () {
  local step
  for step in "${@:?fetch|linux|wasm|dist}"; do
    case $step in dist) dist_app "$APP_BINARY" || return 1 ;; *) run_recipe "$step" || return 1 ;; esac
  done
}
