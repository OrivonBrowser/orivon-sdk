#!/bin/bash
# run.sh <name> <program.wasm> <files folder> [-- program arguments]: one program in Orivon with the steps of steps/<name>.json,
# pictures and result.json in $OUT/<name>.
set -eu
here=$(cd "$(dirname "$0")" && pwd); name=$1 program=$2 files=$3; shift 3
env_for () { case $name in foot*) echo "SHELL=/usr/bin/sh PS1=\$\  LANG=C.UTF-8" ;; xterm) echo "SHELL=/usr/bin/sh PS1=\$\ " ;; mousepad*) echo "XDG_DATA_DIRS=/orivon/app/share GSETTINGS_SCHEMA_DIR=/orivon/app/share/glib-2.0/schemas FONTCONFIG_FILE=/orivon/app/share/fonts.conf GSETTINGS_BACKEND=keyfile GTK_A11Y=none XKB_CONFIG_ROOT=/orivon/app/share/X11/xkb NO_AT_BRIDGE=1 ORIVON_CALL_CASTS=1 GSK_RENDERER=cairo LANG=C.UTF-8" ;; esac; }
vars=()
eval "for v in $(env_for); do vars+=(--env \"\$v\"); done"
bash "$here/../../run-one.sh" "$program" --files "$files" "${vars[@]}" --script "$here/steps/$name.json" --size 800x600 --timeout 300 --out "${OUT:-/tmp/probe-desk}/$name" "$@"
