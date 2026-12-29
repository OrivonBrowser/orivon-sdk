#!/bin/bash
# x11-all.sh [steps]: the X libraries in the order they stand on each other, for the fork build. Steps default to fetch wasm.
set -u
export KIND=${KIND:-fork}
[ $# != 0 ] || set -- fetch wasm
here=$(cd "$(dirname "$0")" && pwd); failed=
for n in xorgproto xtrans xcb-proto libXau libXdmcp libxcb libX11 libXext libXrender libXfixes libXdamage libXcomposite libXrandr libXi \
  libXcursor libXinerama libXft libICE libSM libXt libXmu libXpm libXaw libxkbfile libfontenc libXfont2 libXtst libmd xcb-util \
  xbitmaps xcb-util-renderutil xcb-util-image xcb-util-keysyms xcb-util-wm xcb-util-cursor libxcvt libdrm libxshmfence ncurses xkbcomp x11-apps xterm; do
  [ -f "$here/$n.sh" ] || continue
  case " ${ORIVON_SKIP:-} " in *" $n "*) continue ;; esac
  [ -f "${ORIVON_DEPS:-$W/deps}/$KIND/.built/$n" ] && continue   # delete the mark to build it again
  bash "$here/$n.sh" "$@" || { echo "x11-all: $n failed"; failed="$failed $n"; }
done
[ -z "$failed" ] || { echo "failed:$failed" >&2; exit 1; }
