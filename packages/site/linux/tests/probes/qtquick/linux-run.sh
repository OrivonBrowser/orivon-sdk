#!/bin/sh
# linux-run.sh <folder> <program> [args]: on Linux, under weston, in that folder
export LANG=C.UTF-8 LIBGL_ALWAYS_SOFTWARE=1 XDG_RUNTIME_DIR=${TMPDIR:-/tmp}/xrt WAYLAND_DISPLAY=wl-qq QT_QPA_PLATFORM=wayland QT_WAYLAND_DISABLE_WINDOWDECORATION=1
cd "$1"; shift; exec timeout -k 5 ${LXT:-60} "$@" 2>&1
