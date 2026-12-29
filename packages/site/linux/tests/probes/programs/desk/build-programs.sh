#!/bin/bash
# Needs the environment the recipes in programs/ ask for (BW_ROOT, SHIM, ORIVON_DEPS): see README.md.
cd "$(dirname "$0")/../../../.."
for job in "libs/xterm.sh fetch wasm" "libs/mousepad.sh fetch wasm" "programs/swayimg.sh fetch wasm" "programs/zathura.sh fetch wasm data" "programs/gnome-calculator.sh fetch wasm dist" "programs/baobab.sh fetch wasm dist" "programs/mpv.sh fetch wasm"; do
  n=$(basename ${job%% *} .sh); s=$(date +%s); timeout -k 5 2400 bash $job > ${OUT:-/tmp}/$n.build 2>&1; echo "$n rc=$? $(($(date +%s)-s))s"
done
