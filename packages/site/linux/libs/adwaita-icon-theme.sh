#!/bin/bash
# adwaita-icon-theme 47.0: GTK's icons and cursors. LGPL-3.0 or CC-BY-SA-3.0.
NAME=adwaita-icon-theme V=47.0 URL=https://codeload.github.com/GNOME/adwaita-icon-theme/tar.gz/refs/tags/47.0 FILE=adwaita-icon-theme-47.0.tar.gz
SUM=e0845b6a398b67e048a3b1a2700b4da16f90b95c19d0ea1ff0ba65d78609dd2f
. "$(dirname "$0")/common.sh"
linux () { built linux; }
wasm () { meson_data_build; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
