#!/bin/bash
# Baobab 46.0, GNOME's Disk Usage Analyzer (GPL-2.0-or-later), with GTK 4 and libadwaita: the release Ubuntu 24.04 ships,
# which is the Linux twin. fetch | wasm | dist: writes $W/dist/baobab. valac and the .vala bindings are this machine's.
set -u
NAME=baobab V=46.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/b/baobab/baobab_46.0.orig.tar.xz
SUM=ce4def5c82d05671a5009f7bebcf85ac98675d9d8160d28ad9181b269a72e37c
. "$(dirname "$0")/../libs/common.sh"
. "$(dirname "$0")/gtk-app.sh"
export GTK_DEMOS=${GTK_DEMOS:-false}   # the demos are no part of a program, and take as long as the library
APP_BINARY=baobab
eval "p_$(declare -f cross_file)"
itstool_python () { local p; for p in /usr/bin/python3 /usr/bin/python3.[0-9]*; do "$p" -c 'import libxml2' > /dev/null 2>&1 && { echo "$p"; return; }; done; echo /usr/bin/python3; }
# Its two chart icons are SVG in its own resources.
cross_file () { p_cross_file "$1"; svg_link "$1" && sed -i -e "/^\[binaries\]/a vala = 'valac'" -e "/^\[binaries\]/a itstool = ['$(itstool_python)', '/usr/bin/itstool']" "$1"; }
linux () { built linux; }
wasm () { need wasm glib gtk4 libadwaita librsvg adwaita-icon-theme hicolor-icon-theme gsettings-desktop-schemas shared-mime-info xkeyboard-config && meson_wasm_build; }
test_linux () { :; }
test_host () { :; }
run_app "$@"
