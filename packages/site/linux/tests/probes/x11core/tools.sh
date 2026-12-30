#!/bin/bash
# tools.sh <out>: builds the ordinary X tools (xprop, xwininfo, xev, xdpyinfo, xlsclients, xrandr, xinput, wmctrl, xdotool)
# with the released x11 set, unmodified, from Ubuntu's archive (pinned by SHA-256). Needs the variables of
# `orivon-sdk linux env` (run.sh sets them). Out: <out>/tools.files/<tool>.wasm.
set -eu
out=$(mkdir -p "$1" && cd "$1" && pwd); src=$out/tools-src; bin=$out/tools.files; mkdir -p "$src" "$bin"
pool=http://archive.ubuntu.com/ubuntu/pool
while read -r sum path; do
  file=$src/$(basename "$path")
  [ -f "$file" ] || curl -sSfL -o "$file" "$pool/$path"
  echo "$sum  $file" | sha256sum -c --quiet
  tar -xf "$file" -C "$src"
done <<'LIST'
1cae670777268612efb57618dfdea863882fb0470cfa7dcb2addd1856a2480e5 main/x/x11-utils/x11-utils_7.7+6build2.tar.xz
c84e48e30230ac74eb7fb1014637c9467f717bace33d44bee1e7d8493cc3919d main/x/x11-xserver-utils/x11-xserver-utils_7.7+10build2.tar.xz
64e25434af1309ed0abca1ebebd035f7631bb0bc1bfac5decefe9aa98ccaf611 main/x/xinput/xinput_1.6.4.orig.tar.gz
d78a1efdb62f18674298ad039c5cbdb1edb6e8e149bb3a8e3a01a4750aa3cca9 universe/w/wmctrl/wmctrl_1.07.orig.tar.gz
1723c48b9b437a9637a2ddf3011c19df96dd0f9eba44478e40a5f5419f6d5a56 universe/x/xdotool/xdotool_3.20160805.1.orig.tar.gz
LIST
u=$(echo "$src"/x11-utils-*); s=$(echo "$src"/x11-xserver-utils-*); i=$src/xinput-1.6.4; w=$src/wmctrl-1.07; t=$src/xdotool-3.20160805.1
def=(-w -DPACKAGE_STRING='"tool"' -DPACKAGE_VERSION='"1"' -DPACKAGE_NAME='"tool"' -DPACKAGE_BUGREPORT='"none"' -DVERSION='"1"')
build () { # build <name> "<pkg-config libs>" <flags and sources...>
  local name=$1 libs=$2; shift 2
  orivon-cc -O1 "${def[@]}" "$@" -o "$bin/$name.wasm" $(orivon-pkg-config --static --cflags --libs $libs) -lm || echo "not ok tools.build-$name it does not build"
}
: > "$src/config.h"
build xprop 'x11' -I"$src" "$u"/xprop/{xprop,dsimple,clientwin}.c
build xwininfo 'x11 xcb xcb-shape xcb-icccm x11-xcb' -I"$src" -DHAVE_STRNLEN -DHAVE_STRLCAT -DNO_I18N "$u"/xwininfo/{xwininfo,dsimple,clientwin}.c
build xev 'x11 xrandr' "$u/xev/xev.c"
build xdpyinfo 'x11 xext xtst x11-xcb xcb xi xrender xcomposite xinerama' -I"$src" -DXINPUT -DXRENDER -DCOMPOSITE -DXINERAMA "$u/xdpyinfo/xdpyinfo.c"
build xlsclients 'xcb' -I"$src" -DHAVE_STRNLEN "$u/xlsclients/xlsclients.c"
build xrandr 'x11 xrandr xrender' -I"$src" "$s/xrandr/xrandr.c"
build xinput 'x11 xext xi xrandr xinerama' -I"$src" -DHAVE_XI2=1 -DHAVE_XI21=1 -DHAVE_XI22=1 -DHAVE_XRANDR=1 "$i"/src/*.c
build wmctrl 'x11 xmu glib-2.0' -DHAVE_X11_XMU_WINUTIL_H=1 "$w/main.c"
printf '#define XDO_VERSION "3.20160805.1"\n' > "$t/xdo_version.h"
build xdotool 'x11 xtst xinerama xkbcommon xi' -std=gnu99 -I"$t" "$t"/xdo.c "$t"/xdo_search.c "$t"/xdotool.c "$t"/cmd_*.c
ls "$bin"
