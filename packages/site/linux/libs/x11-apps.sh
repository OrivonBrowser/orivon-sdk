#!/bin/bash
# x11-apps 7.7: xeyes, xclock, xcalc and xlogo, and rendercheck and x11perf, the programs Xwayland is judged with. Linux uses the system's.
NAME=x11-apps V=7.7+11 URL=http://archive.ubuntu.com/ubuntu/pool/main/x/x11-apps/x11-apps_7.7%2b11build3.tar.gz FILE=x11-apps-7.7.tar.gz
SUM=f66608e87ecb368db357184a61443fb3ac5ddf594f2bf6531562243452802ddc
. "$(dirname "$0")/common.sh"
. "$(dirname "$0")/x11-program.sh"
linux () { built linux; }
wasm () {
  need wasm libXaw libXmu libXt libXext libXi libXrender libXft || return 1
  local app; for app in xeyes xclock xcalc xlogo rendercheck x11perf; do program_build $app || return 1; done
  built
}
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
