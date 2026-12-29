#!/bin/bash
# hello.sh <3|4>: hello.c built with the GTK of the prefix into $W/dist/hello<3|4>/app.wasm, with its link map beside it.
NAME=hello V=1
. "$(dirname "$0")/../../libs/common.sh"
major=${1:?3 or 4}; pc=gtk+-3.0; [ "$major" = 3 ] || pc=gtk4
dir=$WORK/$KIND/hello$major; fresh_dir "$dir"; cp "$(dirname "$0")/hello.c" "$dir/"; own "$dir"
wasm_env_file; host_env "$dir"
# GTK 4 asks for EGL through epoxy, which egl_libraries (libs/exports/egl.sh) puts in the prefix.
in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; WASIXCC_RUN_WASM_OPT=yes wasixcc -O1 -Wl,-Map=hello.map hello.c \$(pkg-config --static --cflags --libs $pc) -lEGL -lGLESv2 -o app.wasm" > "$dir/build.log" 2>&1 ||
  { tail -20 "$dir/build.log"; exit 1; }
mkdir -p "$W/dist/hello$major"; cp "$dir/app.wasm" "$dir/hello.map" "$W/dist/hello$major/"; ls -l "$W/dist/hello$major"
