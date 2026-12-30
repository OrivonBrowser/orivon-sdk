#!/bin/sh
# mended-cache.sh <copy of the cache> <libxt source> <motif source> [<libX11 source> <libXext source> [<libXmu source>]]: applies to a copy of a released cache what the recipes
# of this branch would build into the x11 set and the runtime: patched libXt, libMrm, x11-merge, the plain ncurses names,
# xbitmaps.pc and the X core fonts. Needs the kit, llvm-ar, mkfontdir and dpkg-deb. Probes then use ORIVON_LINUX_CACHE=<copy>.
set -eu
cache=$(cd "${1:?a copy of the cache}" && pwd) xt=${2:?libxt source} motif=${3:?motif source}
here=$(cd "$(dirname "$0")" && pwd); libs=$here/../../../libs; sdk=$here/../../../../../sdk/bin/orivon-sdk.js
export ORIVON_LINUX_CACHE="$cache" ORIVON_BUILD=fork
eval "$(node "$sdk" linux env)"
P=$ORIVON_PREFIX; export PATH="$ORIVON_KIT/toolchain/llvm/bin:$PATH"
work=$cache/mended; rm -rf "$work"; mkdir -p "$work"
cp -a "$xt" "$work/libxt"; cp -a "$motif" "$work/motif"
for p in "$libs"/patches/motif/*.patch; do patch -s -p1 -N -d "$work/motif" < "$p"; done
(cd "$work/libxt" && for p in "$libs"/patches/libXt/*.patch; do patch -s -p1 -N < "$p" || true; done &&
  orivon-configure ./configure --prefix=/usr --sysconfdir=/etc --disable-shared --enable-static --disable-specs --enable-malloc0returnsnull CC_FOR_BUILD=cc PKG_CONFIG='orivon-pkg-config --static' > configure.log 2>&1 &&
  make -j2 > make.log 2>&1 && cp src/.libs/libXt.a "$P/lib/libXt.a")
eval "$(sed -n '/^appdefaults ()/p' "$libs/libXt.sh")"; appdefaults "$P"; echo "ok libXt"
if [ -n "${6:-}" ]; then
  cp -a "$6" "$work/libxmu"
  (cd "$work/libxmu" && for p in "$libs"/patches/libXmu/*.patch; do patch -s -p1 -N < "$p"; done &&
    orivon-configure ./configure --prefix=/usr --sysconfdir=/etc --disable-shared --enable-static CC_FOR_BUILD=cc --disable-docs PKG_CONFIG='orivon-pkg-config --static' > configure.log 2>&1 && make -j2 > make.log 2>&1)
  for a in "$P"/lib/lib*.a; do
    [ ! -h "$a" ] || continue
    n=$(llvm-ar t "$a" | grep -cx LocBitmap.o || true); [ "$n" -gt 0 ] || continue
    while [ "$n" -gt 0 ]; do llvm-ar d "$a" LocBitmap.o; n=$((n - 1)); done
    llvm-ar rs "$a" "$work/libxmu/src/LocBitmap.o"
  done
  for runtime in "$cache"/runtime/*/x11; do rm -rf "$runtime/share/X11/bitmaps"; cp -rL "$P/include/X11/bitmaps" "$runtime/share/X11/"; done
  echo "ok libXmu"
fi
if [ -n "${4:-}" ]; then
  cp -a "$4" "$work/libx11"; cp -a "${5:?the libXext source}" "$work/libxext"
  for p in "$libs"/patches/libX11/*.patch; do patch -s -p1 -N -d "$work/libx11" < "$p"; done
  (cd "$work/libx11" && orivon-configure ./configure --prefix=/usr --sysconfdir=/etc --disable-shared --enable-static CC_FOR_BUILD=cc --disable-loadable-i18n --disable-loadable-xcursor --disable-specs --disable-devel-docs --without-xmlto --without-fop --enable-malloc0returnsnull PKG_CONFIG='orivon-pkg-config --static' > configure.log 2>&1 && make -j2 > make.log 2>&1)
  cp "$work/libx11/include/X11/ImUtil.h" "$P/include/X11/ImUtil.h"
  (cd "$work/libxext" && orivon-configure ./configure --prefix=/usr --sysconfdir=/etc --disable-shared --enable-static CC_FOR_BUILD=cc --disable-specs --enable-malloc0returnsnull PKG_CONFIG='orivon-pkg-config --static' > configure.log 2>&1 && make -j2 > make.log 2>&1)
  # Every archive that holds one of the three callers (x11-merge copies libXext's objects into many) gets the new one.
  for a in "$P"/lib/lib*.a; do
    [ ! -h "$a" ] || continue
    for o in "$work"/libx11/src/.libs/ImUtil.o "$work"/libx11/src/.libs/PutImage.o "$work"/libxext/src/.libs/XShm.o "$work"/libx11/src/ImUtil.o "$work"/libx11/src/PutImage.o "$work"/libxext/src/XShm.o; do
      [ -f "$o" ] || continue
      # An archive may hold the member more than once: all of them go.
      n=$(llvm-ar t "$a" | grep -cx "$(basename "$o")" || true)
      [ "$n" -gt 0 ] || continue
      while [ "$n" -gt 0 ]; do llvm-ar d "$a" "$(basename "$o")"; n=$((n - 1)); done
      llvm-ar rs "$a" "$o"
    done
  done
  echo "ok libX11"
fi
(cd "$work/motif" && ac_cv_file__usr_X_include_X11_X_h=no ac_cv_file__usr_X11R6_include_X11_X_h=no ac_cv_func_setpgrp_void=yes \
  orivon-configure ./configure --prefix=/usr --sysconfdir=/etc --enable-static --disable-shared --disable-printing --enable-xft PKG_CONFIG='orivon-pkg-config --static' CPPFLAGS="-I$P/include/freetype2" CFLAGS='-O2 -Wno-implicit-function-declaration -Wno-implicit-int -Wno-int-conversion -Wno-incompatible-function-pointer-types' > configure.log 2>&1 &&
  cc -O2 -w -I. -Iinclude config/util/makestrs.c -o config/util/makestrs > make.log 2>&1 &&
  make -j2 -C include >> make.log 2>&1 && make -j2 -C lib/Xm >> make.log 2>&1 && make -j2 -C lib/Mrm >> make.log 2>&1 &&
  cp lib/Mrm/.libs/libMrm.a "$P/lib/" && mkdir -p "$P/include/Mrm" && cp lib/Mrm/MrmPublic.h lib/Mrm/MrmDecls.h "$P/include/Mrm/")
echo "ok libMrm"
rm -f "$P"/.built/merged-*
bash "$libs/x11-merge.sh" "$P"; echo "ok x11-merge"
eval "$(sed -n '/^linux_names ()/,/^}/p' "$libs/ncurses.sh")"; linux_names "$P"; echo "ok ncurses names"
mkdir -p "$P/share/pkgconfig"
printf '%s\n' 'prefix=${pcfiledir}/../..' 'includedir=${prefix}/include' '' 'Name: X bitmaps' 'Description: Bitmaps that are shared between X applications' 'Version: 1.1.1' 'Cflags: -I${includedir}' 'Libs:' > "$P/share/pkgconfig/xbitmaps.pc"
for runtime in "$cache"/runtime/*/; do
  [ -d "$runtime/x11" ] && ORIVON_LIBS_WORK=$work bash "$libs/xfonts.sh" "$runtime/x11/share/fonts/X11" && echo "ok fonts"
done
