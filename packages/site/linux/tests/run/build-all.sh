#!/bin/bash
# build-all.sh <chain>...: every program that has a recipe here, with the libraries it stands on, built for the fork kind.
# Chains: base (libraries all stand on; run it first), wayland (clients, foot), sdl (sound, SDL, games, vulkan), x11,
# media (mpv).
# Each step keeps its log in $LOGS and is skipped once it succeeded; a step that fails is named and the rest go on.
# Needs the C library's env (W, BW_ROOT, SHIM, BW_TOOLS) and its sysroots. collect.sh lays the results out for matrix.mjs.
set -u
UI=$(cd "$(dirname "$0")/../.." && pwd); LOGS=${LOGS:-$W/logs}; mkdir -p "$LOGS"
export KIND=fork JOBS=${JOBS:-2} DEPS=$W/deps/fork
step () { # step <name> <command...>
  local name=$1; shift
  [ -f "$LOGS/$name.ok" ] && return 0
  local from=$SECONDS
  if "$@" > "$LOGS/$name.log" 2>&1; then touch "$LOGS/$name.ok"; echo "ok $name $((SECONDS - from))s"
  else echo "FAILED $name $((SECONDS - from))s: $(tail -3 "$LOGS/$name.log" | tr '\n' ' ' | cut -c1-300)"; return 1; fi
}
lib () { step "lib-$1" bash "$UI/libs/$1.sh" fetch wasm; }
prog () { local p=$1; shift; step "prog-$p" bash "$UI/programs/$p.sh" fetch "$@"; }
clients () { DEPS=$DEPS bash "$UI/tests/run/clients/build.sh" wasm "$W/build/clients-wasm" && bash "$UI/tests/run/clients/build.sh" linux "$W/build/clients-linux" &&
  DEPS=$DEPS bash "$UI/tests/run/clients/weston.sh" wasm "$W/build/clients-wasm" && bash "$UI/tests/run/clients/weston.sh" linux "$W/build/clients-linux"; }
# The client that plays, draws and asks for a file at once.
allclient () {
  local out=$W/build/clients-wasm; mkdir -p "$out"; wayland-scanner client-header /usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml "$out/xdg-shell-client-protocol.h"
  wayland-scanner private-code /usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml "$out/xdg-shell-protocol.c"
  WASIXCC_PIC=no WASIXCC_WASM_EXCEPTIONS=no WASIXCC_RUN_WASM_OPT=yes wasixcc -O2 -I"$out" -I"$UI/tests/run/clients" "$UI/tests/run/clients/all.c" "$out/xdg-shell-protocol.c" -o "$out/all.wasm" \
    $(PKG_CONFIG_PATH= PKG_CONFIG_LIBDIR=$DEPS/lib/pkgconfig:$BW_ROOT/build/sysroots/sysroot/lib/wasm32-wasi/pkgconfig pkg-config --static --cflags --libs wayland-client dbus-1 libpulse-simple) -lm
}
for chain in "$@"; do
  case $chain in
    base) for n in zlib expat libpng libjpeg-turbo pcre2 wayland wayland-protocols xkeyboard-config xkbcommon freetype pixman fontconfig; do lib $n; done
      step lib-gl bash "$UI/gpu/gl/build.sh" fork "$DEPS" ;;
    wayland) step clients clients
      step prog-foot bash "$UI/programs/foot.sh" fetch linux wasm ;;
    sdl) lib vulkan-headers; step lib-vk bash "$UI/gpu/vk/build.sh" fork "$DEPS"
      step lib-pulse bash "$UI/libs/pulse.sh" wasm
      for n in sdl2 sdl2-image sdl2-mixer sdl2-net sdl2-ttf sdl3; do step "lib-$n-linux" bash "$UI/libs/$n.sh" linux; step "lib-$n" bash "$UI/libs/$n.sh" wasm; done
      lib dbus; step client-all allclient
      prog chocolate-doom linux wasm data; prog scummvm linux wasm data; prog vkcube linux wasm; prog vkquake linux wasm data ;;
    media) step prog-mpv bash "$UI/programs/mpv.sh" fetch linux wasm ;;
    x11) step lib-x11 bash "$UI/libs/x11-all.sh"; lib xwayland ;;
    *) echo "no chain $chain" >&2; exit 64 ;;
  esac
done
