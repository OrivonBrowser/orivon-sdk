#!/bin/bash
# programs.sh linux|wasm|pictures-linux|pictures-host|wayland-linux|wayland-host [gallery quick featherpad]: the programs Qt is judged by, built
# against each installation: the widgets gallery and a Qt Quick scene, which write a picture of themselves, and
# FeatherPad. Binaries in $OUT/programs-<side>/, pictures in $OUT/pictures/<name>-<side>.ppm.
. "$(dirname "$0")/../../libs/qt-common.sh"
HERE_QT=$(cd "$(dirname "$0")" && pwd)
FP_V=1.6.4 FP_SUM=1442f14aefdb0de26822562d69c446b0e2b4e607597925a2e0c2c7b063e1654e
step=${1:?linux|wasm|pictures-linux|pictures-host|wayland-linux|wayland-host}; shift
names=${*:-gallery quick featherpad}

source_of () { # source_of <name>: a copy under $OUT/src the sandbox can read
  local to=$OUT/src/program-$1
  rm -rf "$to"; mkdir -p "$to"
  case $1 in
    featherpad)
      fetch https://codeload.github.com/tsujan/FeatherPad/tar.gz/refs/tags/V$FP_V $FP_SUM featherpad-$FP_V.tar.gz
      cp -a "$OUT/src/FeatherPad-$FP_V/." "$to/" ;;
    controls) cp -a "$OUT/src/qtdeclarative/examples/quickcontrols/gallery/." "$to/" ;;
    *) cp -a "$HERE_QT/$1/." "$to/" ;;
  esac
  chmod -R a+rX "$to"
}
options () {
  case $1 in
    gallery) echo "-DGALLERY=$OUT/src/qtbase/examples/widgets/gallery" ;;
    featherpad) echo "-DWITHOUT_X11=ON" ;;
  esac
}
build () { # build <linux|wasm> <name>
  local side=$1 name=$2 dir=$OUT/programs-$1/$2 args
  source_of "$name"; mkdir -p "$dir"; own "$OUT/programs-$side" "$dir"
  args="-DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_COMPILER_LAUNCHER=ccache $(options "$name")"
  # Linux's libwayland-egl is shared, so it is not among what was folded into the platform plugin.
  [ $side != linux ] || args="$args -DCMAKE_CXX_STANDARD_LIBRARIES=-lwayland-egl"
  if [ $side = linux ]; then
    sandbox "$dir" sh -c "export CCACHE_DIR='$CCACHE_DIR'; '$QT_HOST/bin/qt-cmake' -S '$OUT/src/program-$name' -B build -G Ninja $args > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
  else
    cross_toolchain "$dir"; own "$dir"
    sandbox "$dir" sh -c "$(cross_env "$dir"); cmake -S '$OUT/src/program-$name' -B build -G Ninja $args -DCMAKE_TOOLCHAIN_FILE='$dir/toolchain.cmake' -DQT_HOST_PATH='$QT_HOST' -DCMAKE_PREFIX_PATH='$DEPS/eh' > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1" || first_errors "$dir/make.log" "$dir/configure.log"
  fi
}
binary () { case $2 in gallery) echo "$OUT/programs-$1/gallery/build/galleryshot" ;; quick) echo "$OUT/programs-$1/quick/build/quickshot" ;; controls) echo "$OUT/programs-$1/controls/build/galleryexample" ;; moving) echo "$OUT/programs-$1/moving/build/moving" ;; *) echo "$OUT/programs-$1/featherpad/build/featherpad/featherpad" ;; esac; }
# What a program is started with under the compositor. FeatherPad is kept to itself: no bus to look for another copy.
arguments () { case $1 in featherpad) echo --standalone ;; esac; }
picture () { # picture <linux|host> <name>
  local side=$1 name=$2 dir=$OUT/pictures bin
  mkdir -p "$dir/run" "$dir/root/usr/share/fonts/truetype/dejavu" "$dir/root/etc/fonts" "$dir/root/tmp"
  cp "$HERE_QT/fonts.conf" "$dir/fonts.conf"; cp "$HERE_QT/fonts.conf" "$dir/root/etc/fonts/fonts.conf"
  cp /usr/share/fonts/truetype/dejavu/*.ttf "$dir/root/usr/share/fonts/truetype/dejavu/"
  rm -f "$dir/$name-$side.ppm" "$dir/root/tmp/$name.ppm"  # an earlier run's picture would pass for this one's
  bin=$(binary "$([ $side = linux ] && echo linux || echo wasm)" "$name")
  local envs="QT_QPA_PLATFORM=offscreen QT_QUICK_BACKEND=software QT_QPA_PLATFORMTHEME= LANG=C.UTF-8"
  own "$dir"; chmod 700 "$dir/run"
  if [ $side = linux ]; then
    sandbox "$dir" sh -c "env $envs XDG_RUNTIME_DIR='$dir/run' FONTCONFIG_FILE='$dir/fonts.conf' HOME='$dir' timeout -k 5 120 '$bin' '$dir/$name-linux.ppm' > '$dir/$name-linux.log' 2>&1"
  else
    cp "$bin" "$dir/root/$name"; own "$dir/root"
    sandbox "$dir" sh -c "export PATH='$(dirname "$(command -v node)")':\$PATH SHIM='$SHIM' HOSTRUN_ROOT='$dir/root' HOSTRUN_SECONDS=200 $envs HOME=/tmp XDG_RUNTIME_DIR=/tmp; cd '$dir/root'; timeout -k 5 220 '$HERE/hostrun' ./$name /tmp/$name.ppm > '$dir/$name-host.log' 2>&1"
    cp "$dir/root/tmp/$name.ppm" "$dir/$name-host.ppm" 2> /dev/null
  fi
  echo "$name $side: exit $? $(tail -2 "$dir/$name-$side.log" | cut -c1-200)"
  [ -f "$dir/$name-$side.ppm" ] || { echo "FAIL $name $side: no picture"; red=1; }
  if [ -f "$dir/$name-linux.ppm" ] && [ -f "$dir/$name-host.ppm" ]; then node "$HERE_QT/compare.mjs" "$dir/$name-linux.ppm" "$dir/$name-host.ppm" || red=1; fi
}
# wayland <linux|host> <name>: the program over its Wayland platform plugin, under wayland/shot-compositor.c.
wayland () {
  local side=$1 name=$2 dir=$OUT/pictures bin shot
  mkdir -p "$dir/run" "$dir/root/run" "$dir/root/tmp" "$dir/root/usr/share/fonts/truetype/dejavu" "$dir/root/etc/fonts" "$dir/root/usr/share/X11"
  cp "$HERE_QT/fonts.conf" "$dir/fonts.conf"; cp "$HERE_QT/fonts.conf" "$dir/root/etc/fonts/fonts.conf"
  cp /usr/share/fonts/truetype/dejavu/*.ttf "$dir/root/usr/share/fonts/truetype/dejavu/"
  cp -a /usr/share/X11/xkb "$dir/root/usr/share/X11/"
  bin=$(binary "$([ $side = linux ] && echo linux || echo wasm)" "$name")
  shot=$OUT/wayland/$([ $side = linux ] && echo linux || echo wasm)/shot-compositor
  rm -f "$dir/$name-wayland-$side.ppm" "$dir/root/tmp/wl.ppm"
  local envs="QT_QPA_PLATFORM=wayland QT_WAYLAND_DISABLE_WINDOWDECORATION=1 QT_QUICK_BACKEND=${QT_QUICK_BACKEND:-software} LANG=C.UTF-8"
  own "$dir"; chmod 700 "$dir/run" "$dir/root/run"
  if [ $side = linux ]; then
    sandbox "$dir" sh -c "env $envs XDG_RUNTIME_DIR='$dir/run' FONTCONFIG_FILE='$dir/fonts.conf' HOME='$dir' timeout -k 5 150 '$shot' '$dir/$name-wayland-linux.ppm' '$bin' $(arguments "$name") > '$dir/$name-wayland-linux.log' 2>&1"
  else
    cp "$bin" "$dir/root/$name"; cp "$shot" "$dir/root/shot-compositor"; own "$dir/root"
    sandbox "$dir" sh -c "export PATH='$(dirname "$(command -v node)")':\$PATH SHIM='$SHIM' HOSTRUN_ROOT='$dir/root' HOSTRUN_SECONDS=180 $envs ORIVON_MEMFD_OWN=1 XDG_RUNTIME_DIR=/run HOME=/tmp; cd '$dir/root'; timeout -k 5 200 '$HERE/hostrun' ./shot-compositor /tmp/wl.ppm ./$name $(arguments "$name") > '$dir/$name-wayland-host.log' 2>&1"
    cp "$dir/root/tmp/wl.ppm" "$dir/$name-wayland-host.ppm" 2> /dev/null
  fi
  echo "$name wayland $side: exit $? $(tail -1 "$dir/$name-wayland-$side.log" | cut -c1-200)"
  [ -f "$dir/$name-wayland-$side.ppm" ] || { echo "FAIL $name $side: no picture"; red=1; }
  if [ -f "$dir/$name-wayland-linux.ppm" ] && [ -f "$dir/$name-wayland-host.ppm" ]; then node "$HERE_QT/compare.mjs" "$dir/$name-wayland-linux.ppm" "$dir/$name-wayland-host.ppm" || red=1; fi
}
for n in $names; do
  case $step in
    linux | wasm) build "$step" "$n" || red=1 ;;
    pictures-linux) [ "$n" = featherpad ] || picture linux "$n" ;;
    pictures-host) [ "$n" = featherpad ] || picture host "$n" ;;
    wayland-linux) wayland linux "$n" ;;
    wayland-host) wayland host "$n" ;;
    *) exit 64 ;;
  esac
done
exit ${red:-0}
