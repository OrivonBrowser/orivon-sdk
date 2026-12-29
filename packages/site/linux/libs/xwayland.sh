#!/bin/bash
# Xwayland 23.2.6, rootless, drawing in software: no glamor, no GLX, MIT-SHM on. With xsession, which starts it at the first
# DISPLAY connection, and the keymap of the default layout compiled ahead. Linux uses the system's Xwayland.
NAME=xwayland V=23.2.6 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/xwayland/xwayland_23.2.6.orig.tar.xz FILE=xwayland-23.2.6.tar.xz
SUM=1c9a366b4e7ccadba0f9bd313c59eae12d23bd72543b22a26eaf8b20835cfc6d
. "$(dirname "$0")/common.sh"
KEEP_PROGRAMS=yes
OPTS="-Dglamor=false -Dglx=false -Dxdmcp=false -Dipv6=false -Dsecure-rpc=false -Dinput_thread=false -Ddri3=false -Ddrm=false -Dxwayland_ei=false
 -Dxwayland_eglstream=false -Dlibunwind=false -Dxselinux=false -Dlibdecor=false -Ddocs=false -Dmitshm=true -Dsha1=libc
 -Dlisten_tcp=false -Dxvfb=false -Dxkb_dir=/usr/share/X11/xkb -Dxkb_output_dir=/tmp -Dxkb_bin_dir=/usr/bin
 -Ddefault_font_path=built-ins"
# libmd stands in as the C library's SHA1: meson does not find a static library of another folder by name.
eval "x_$(declare -f cross_file)"
cross_file () { x_cross_file "$1"; sed -i "s|^c_link_args = \[|c_link_args = ['-lmd', |" "$1"; }
linux () { built linux; }
wasm () {
  need wasm wayland wayland-protocols pixman xorgproto xtrans libXau libxkbfile libXfont2 libxcvt libmd libdrm libxshmfence xkbcomp xkeyboard-config || return 1
  meson_wasm_build $(echo $OPTS) || return 1
  # The launcher that starts the server when a program first connects.
  local dir; dir=$(wdir); cp "$LIBS/xwayland/xsession.c" "$dir/"; own "$dir"
  in_wasm "$dir" "WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 -Wall xsession.c -o xsession" || return 1
  install -m755 "$dir/xsession" "$DEPS/bin/xsession"
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
