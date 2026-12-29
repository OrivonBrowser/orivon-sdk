#!/bin/bash
# run.sh <out folder> [script...]: builds the probes with the released kit and runs the scenarios in Orivon, one line a
# check. ORIVON names a built browser checkout, ORIVON_LINUX_CACHE the kit and the sets. Each scenario is
# run by ../run-one.sh. Scripts: question crash limits resize split revoke grants absent stands scale (all of them when none is named); soak takes
# MINUTES (default 30). The vkcube rows need build/vkcube.wasm (programs/vkcube.sh); soak also needs build/es2gears.wasm, build/wf.wasm
# (the GTK 4 widget factory) and its data folder in GTK_FILES.
set -eu
here=$(cd "$(dirname "$0")" && pwd); linux=$here/../../..; out=$(mkdir -p "${1:?out}" && cd "$1" && pwd); shift
build=$out/build; mkdir -p "$build"
eval "$(ORIVON_BUILD=fork node "$linux/../../sdk/bin/orivon-sdk.js" linux env)"
xml=$ORIVON_PREFIX/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$build/xdg-shell-client-protocol.h"
wayland-scanner private-code "$xml" "$build/xdg-shell-protocol.c"
libs () { orivon-pkg-config --static --cflags --libs "$@"; }
(
  cd "$build"
  # shellcheck disable=SC2046
  orivon-cc -O2 -I. "$here/gpu.c" xdg-shell-protocol.c $(libs egl glesv2 wayland-egl wayland-client vulkan) -lm -o gpu.wasm
  for name in shm anim; do
    # shellcheck disable=SC2046
    orivon-cc -O2 -I. -I"$linux/tests/run/clients" "$linux/tests/run/clients/$name.c" xdg-shell-protocol.c $(libs wayland-client) -o $name.wasm
  done
  for name in three many; do orivon-cc -O1 "$here/$name.c" -o $name.wasm; done
)
[ $# -gt 0 ] || set -- question crash limits resize split revoke grants absent stands scale
failed=0
for script in "$@"; do
  PROGRAMS=$build OUT=$out/$script OTIME=${OTIME:-$(( ${MINUTES:-30} * 60 + 900 ))} bash "$here/../run-one.sh" "$here/$script.mjs" | grep -E '^(ok|not ok|#)' || failed=1
done
exit $failed
