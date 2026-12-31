#!/bin/bash
# checked.sh [starts] [program [argument]...]: the X server's source with the patches of libs/patches/xwayland, built for this
# computer with AddressSanitizer, is started that many times (20) under Weston with the display's window manager and an X
# program (xeyes), each ended after a while of another length. What a tab does not notice, a block freed twice for one,
# is reported here with its place. Needs meson, ninja, weston, x11-apps and the headers Xwayland is built with. ESBUILD
# names esbuild; WORK keeps the build.
set -eu
here=$(cd "$(dirname "$0")" && pwd); libs=$here/../../libs
starts=${1:-20}; shift || true; [ $# != 0 ] || set -- xeyes
dir=${WORK:-$(mktemp -d)}; mkdir -p "$dir/xdg"; chmod 700 "$dir/xdg"
eval "$(grep -hE '^NAME=|^SUM=' "$libs/xwayland.sh")"
if [ ! -x "$dir/build/hw/xwayland/Xwayland" ]; then
  [ -f "$dir/$FILE" ] || curl -sSfL --retry 3 -o "$dir/$FILE" "$URL"
  echo "$SUM  $dir/$FILE" | sha256sum -c --status -
  rm -rf "$dir/src" "$dir/build"; mkdir "$dir/src"; tar xf "$dir/$FILE" --strip-components=1 -C "$dir/src"
  for patch in "$libs"/patches/xwayland/*.patch; do patch -s -p1 -d "$dir/src" < "$patch"; done
  meson setup "$dir/build" "$dir/src" --buildtype=debugoptimized -Db_sanitize=address -Dglamor=false -Dglx=false -Dxdmcp=false -Dipv6=false \
    -Dsecure-rpc=false -Dinput_thread=false -Ddri3=false -Dxwayland_ei=false -Dxwayland_eglstream=false -Dlibunwind=false -Dlibdecor=false \
    -Ddocs=false -Dsha1=libmd -Dxvfb=false -Dxkb_dir=/usr/share/X11/xkb -Dxkb_output_dir=/tmp -Dxkb_bin_dir=/usr/bin -Ddefault_font_path=built-ins > "$dir/build.log"
  ninja -C "$dir/build" -j"${JOBS:-2}" hw/xwayland/Xwayland >> "$dir/build.log"
fi
"${ESBUILD:-$here/../../../../../node_modules/.bin/esbuild}" "$here/checked.ts" --bundle --platform=node --format=esm --outfile="$dir/checked.mjs" --log-level=warning
export XDG_RUNTIME_DIR=$dir/xdg WAYLAND_DISPLAY=wayland-checked
weston --backend=headless --socket=$WAYLAND_DISPLAY --idle-time=0 > "$dir/weston.log" 2>&1 & weston=$!
trap 'kill $weston 2> /dev/null; [ -n "${WORK:-}" ] || rm -rf "$dir"' EXIT
for _ in $(seq 50); do [ ! -S "$dir/xdg/$WAYLAND_DISPLAY" ] || break; sleep 0.1; done
node "$dir/checked.mjs" "$starts" "$dir/build/hw/xwayland/Xwayland" "$@"
