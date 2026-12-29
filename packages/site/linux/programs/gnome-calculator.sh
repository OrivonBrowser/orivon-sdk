#!/bin/bash
# GNOME Calculator 46.3 (GPL-3.0-or-later) with GTK 4 and libadwaita: the release Ubuntu 24.04 ships, which is the Linux twin.
# fetch | wasm | dist: writes $W/dist/gnome-calculator. valac and the .vala bindings of GTK and libadwaita are this machine's.
set -u
NAME=gnome-calculator V=46.3 URL=http://archive.ubuntu.com/ubuntu/pool/main/g/gnome-calculator/gnome-calculator_46.3.orig.tar.xz
SUM=b618971170daea343e4b61076da64956aec29d7c036cf1577ede6caa331afb53
. "$(dirname "$0")/../libs/common.sh"
. "$(dirname "$0")/gtk-app.sh"
export GTK_DEMOS=${GTK_DEMOS:-false}   # the demos are no part of a program, and take as long as the library
APP_BINARY=gnome-calculator
OPTS="-Ddisable-introspection=true -Dgci=false -Ddoc=false -Dgcalc=true"
eval "p_$(declare -f cross_file)"
# The manual is made with itstool, which imports libxml2: where python3 is a version without it, another one runs it.
itstool_python () { local p; for p in /usr/bin/python3 /usr/bin/python3.[0-9]*; do "$p" -c 'import libxml2' > /dev/null 2>&1 && { echo "$p"; return; }; done; echo /usr/bin/python3; }
# libmpc stands on MPFR and GMP, which the program's build names by neither file.
cross_file () { p_cross_file "$1"; sed -i -e "/^\[binaries\]/a vala = 'valac'" -e "/^\[binaries\]/a itstool = ['$(itstool_python)', '/usr/bin/itstool']" -e "s/^c_link_args = \[/c_link_args = ['-lmpfr', '-lgmp', /" "$1"; }
linux () { built linux; }
wasm () { need wasm glib gtk4 libadwaita gtksourceview5 libsoup3 libxml2 libgee mpfr mpc adwaita-icon-theme hicolor-icon-theme gsettings-desktop-schemas shared-mime-info xkeyboard-config && meson_wasm_build $OPTS "-Dlibpath=$DEPS/lib"; }
test_linux () { :; }
test_host () { :; }
run_app "$@"
