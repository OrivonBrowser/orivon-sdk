#!/bin/bash
# GIMP 3.0.4 (GPL-3.0-or-later) with GTK 3 and GEGL, as its project released it: no Python, no Script-Fu console, no help
# browser. Its file plug-ins are one program the site ships at each plug-in's path (gimp/plugins.c).
#   gimp.sh [fetch] [linux] [wasm] [data]     KIND=fork
set -u
NAME=gimp V=3.0.4 URL=http://archive.ubuntu.com/ubuntu/pool/universe/g/gimp/gimp_3.0.4.orig.tar.xz
SUM=8caa2ec275bf09326575654ac276afc083f8491e7cca45d19cf29e696aecab25
. "$(dirname "$0")/../libs/common.sh"
HERE_GIMP=$LIBS/../programs/gimp
DIST=${DIST_DIR:-$W/dist}/gimp
OPTS="-Djavascript=disabled -Dlua=false -Dvala=disabled -Dwebkit-unmaintained=false -Dopenmp=disabled -Dprint=false -Dlibunwind=false \
-Dlibbacktrace=false -Dalsa=disabled -Dgudev=disabled -Dxcursor=disabled -Dxpm=disabled -Dmng=disabled -Dwmf=disabled -Dopenexr=disabled \
-Dheif=disabled -Djpeg-xl=disabled -Djpeg2000=disabled -Daa=disabled -Dfits=disabled -Dghostscript=disabled -Dilbm=disabled \
-Dlinux-input=disabled -Dheadless-tests=disabled -Dcheck-update=no -Drelocatable-bundle=no -Denable-console-bin=false -Dvector-icons=false"
PLUGINS="file-png:plug-ins/common/file-png file-jpeg:plug-ins/file-jpeg/file-jpeg file-tiff:plug-ins/file-tiff/file-tiff file-webp:plug-ins/file-webp/file-webp"
# A distribution whose python3 is newer than its GObject introspection has a scanner that does not start: it is run with the
# Python it was built for, where that is another.
linux () {
  need linux babl gegl || return 1
  local v; for v in /usr/bin/python3.*[0-9]; do "$v" -c 'import sys; sys.path.append("/usr/lib/x86_64-linux-gnu/gobject-introspection"); import gi._gi, giscanner.sourcescanner' 2> /dev/null && break; done
  mkdir -p "$LDEPS/bin"; printf '#!/bin/sh\nexec %s /usr/bin/g-ir-scanner "$@"\n' "$v" > "$LDEPS/bin/g-ir-scanner"; chmod +x "$LDEPS/bin/g-ir-scanner"
  # meson looks python3 up on the PATH, which starts at $LDEPS/bin: the machine's first may be one without PyGObject.
  ln -sf "$v" "$LDEPS/bin/python3"
  printf '[binaries]\ng-ir-scanner = %s\n' "'$LDEPS/bin/g-ir-scanner'" > "$LDEPS/gimp-native.ini"
  meson_linux_build $OPTS --native-file "$LDEPS/gimp-native.ini"
}
# Three things GIMP's configuration asks for that the built program never links: GObject introspection (no .gir in a cross
# build) and poppler (PDF plug-ins, not built). An empty description lets configuration pass.
stubs () {
  local dir=$1/stubs n; mkdir -p "$dir"
  # A cross build also asks for a GIMP of this machine, which only tests and documentation run.
  printf '#!/bin/sh\nexit 1\n' > "$dir/gimp-console-3.0"; chmod +x "$dir/gimp-console-3.0"
  for n in gobject-introspection-1.0:1.80.0 poppler-glib:24.02.0 poppler-data:0.4.12; do
    printf 'prefix=/usr\ng_ir_scanner=g-ir-scanner\ng_ir_compiler=g-ir-compiler\ndatadir=/usr/share\nName: %s\nDescription: not linked\nVersion: %s\n' "${n%:*}" "${n#*:}" > "$dir/${n%:*}.pc"
  done
}
# The library's own description names the folder it was built in, and the path is compiled into GIMP: this one names a page's.
brushes_pc () {
  printf 'brushesdir=/usr/share/mypaint-data/1.0/brushes\nName: mypaint-brushes\nDescription: MyPaint brushes\nVersion: 1.3.1\n' > "$1/stubs/mypaint-brushes-1.0.pc"
}
# relink <target> <out> <extra>...: the command ninja links <target> with, with more to link and another output.
link_of () { (cd "$1/build" && ninja -t commands "$2" | tail -n 1); }
wasm () {
  need wasm glib gtk3 babl gegl json-glib lcms2 libmypaint mypaint-brushes gexiv2 libarchive appstream-glib libwebp tiff librsvg bzip2 xz &&
    need linux babl gegl || return 1
  local dir; dir=$(wdir); wasm_env_file
  if [ ! -f "$dir/build/build.ninja" ]; then
    fresh_dir "$dir"; mkdir -p "$dir/build"; cp -a "$(tree_of)" "$dir/src"
    cross_file "$dir/cross.ini"; host_env "$dir"; stubs "$dir"; brushes_pc "$dir"; own "$dir"
    in_wasm "$dir" "export PATH=\"\$PATH:$dir/stubs\" HOSTRUN_ROOT='$dir' SHIM='$SHIM' PKG_CONFIG_LIBDIR=\"$dir/stubs:\$PKG_CONFIG_LIBDIR\"; unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS; meson setup build src --cross-file cross.ini --buildtype=release --prefix=/usr --libdir=lib --sysconfdir=/usr/etc --localstatedir=/var -Ddefault_library=static -Dprefer_static=true -Dshmem-type=none $OPTS > configure.log 2>&1" ||
      { first_errors "$dir/configure.log"; return 1; }
  fi
  python3 -I "$HERE_GIMP/host-tools.py" "$dir/build/build.ninja" && own "$dir/build/build.ninja" && build_app && build_plugins
}
build_app () {
  local dir link ops= n; dir=$(wdir)
  # Compiled in pictures (cursors, icons) register themselves from a constructor in an archive member nothing names.
  local pictures=; for n in gimp_tool_cursors gimp_color_picker_cursors gimp_core_pixbufs gimp_icon_pixbufs lebl_dialog; do pictures="$pictures -Wl,-u,${n}_get_resource"; done
  # Only what is linked: the other targets (documentation, every plug-in) are not built.
  in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' SHIM='$SHIM' && WASIXCC_RUN_WASM_OPT=no ninja -k 0 -j$JOBS app/gimp-3.0 > ../make.log 2>&1" ||
    { grep -qE "^(\.\./|FAILED: app/.*\.o)" "$dir/make.log" && { first_errors "$dir/make.log"; return 1; }; }
  for n in $(cd "$DEPS/lib" && ls libgegl-ops-*.a); do n=${n#libgegl-ops-}; ops="$ops -Wl,-u,gegl_register_${n%.a} $DEPS/lib/libgegl-ops-$n"; done
  for n in $(cd "$DEPS/lib" && ls libbabl-ext-*.a); do n=${n#libbabl-ext-}; ops="$ops -Wl,-u,babl_ext_init_${n%.a} $DEPS/lib/libbabl-ext-$n"; done
  link=$(link_of "$dir" app/gimp-3.0); cp "$HERE_GIMP/gegl-ops.c" "$dir/"; own "$dir/gegl-ops.c"
  in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' SHIM='$SHIM' && wasixcc -O1 -c ../gegl-ops.c -o ../gegl-ops.o \$(pkg-config --cflags gegl-0.4) -I$DEPS/include && WASIXCC_RUN_WASM_OPT=yes $link -Wl,--wrap=babl_init $pictures ../gegl-ops.o $ops \$(pkg-config --static --libs gegl-0.4) -Wl,--start-group -lgegl-npd-0.4 -lrgbe -lgegl_ctx -lgegl-sc-0.4 -lnsgif -lp2tc -lp2tc_refine -lp2tc_render -Wl,--end-group" > "$dir/link.log" 2>&1 ||
    { first_errors "$dir/link.log"; return 1; }
  # Without debugging sections and rewritten once for the host, as a site serves it.
  mkdir -p "$PROG_OUT/programs" && cp "$dir/build/app/gimp-3.0" "$PROG_OUT/programs/gimp.wasm" && ship "$PROG_OUT/programs/gimp.wasm"
}
# Every plug-in's objects, each compiled again with its own names for what it defines, so that four programs make one.
build_plugins () {
  local dir entry name target objs o names defs cmd; dir=$(wdir)
  local all=
  for entry in $PLUGINS; do
    name=${entry%%:*}; target=${entry#*:}; defs=
    objs=$(cd "$dir/build" && ninja -t inputs "$target" | grep -E "^${target}\.p/.*\.o$" | tr '\n' ' ')
    in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && ninja -j$JOBS $objs > ../plugin.log 2>&1" || { first_errors "$dir/plugin.log"; return 1; }
    # A run before this one left them renamed: compiled once as the build says, so that the names read are the source's.
    for o in $objs; do
      cmd=$(cd "$dir/build" && ninja -t commands "$o" | tail -n 1)
      in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && $cmd" >> "$dir/plugin.log" 2>&1 || { first_errors "$dir/plugin.log"; return 1; }
    done
    names=$(cd "$dir/build" && llvm-nm --defined-only --extern-only $objs | awk 'NF > 1 && $(NF-1) ~ /^[TWDBRC]$/ { print $NF }' | grep -vE '^(main$|__|\.|_)' | sort -u)
    for o in $names; do defs="$defs -D$o=${name//-/_}_$o"; done
    for o in $objs; do
      cmd=$(cd "$dir/build" && ninja -t commands "$o" | tail -n 1)
      in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && ${cmd/ -c / $defs -Dmain=plugin_${name//-/_}_main -c }" >> "$dir/plugin.log" 2>&1 || { first_errors "$dir/plugin.log"; return 1; }
      all="$all $o"
    done
  done
  cp "$HERE_GIMP/plugins.c" "$dir/"; own "$dir/plugins.c"
  # The libraries of the build a plug-in links, which building its objects alone does not make.
  local needed; needed=$(for entry in $PLUGINS; do link_of "$dir" "${entry#*:}" | tr ' ' '\n' | grep -E '^lib[a-z]+/.*\.a$'; done | sort -u | tr '\n' ' ')
  in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && ninja -j$JOBS $needed >> ../plugin.log 2>&1" || { first_errors "$dir/plugin.log"; return 1; }
  local libs; libs=$(link_of "$dir" plug-ins/file-jpeg/file-jpeg)
  # The command of one plug-in, with every plug-in's objects in place of its own and the libraries of all four.
  local others=; for entry in $PLUGINS; do others="$others $(link_of "$dir" "${entry#*:}" | tr ' ' '\n' | grep -E '\.a$' | tr '\n' ' ')"; done
  libs=$(echo "$libs" | sed "s| plug-ins/file-jpeg/file-jpeg\.p/[^ ]*\.o||g; s|-o plug-ins/file-jpeg/file-jpeg|-o ../plugins.wasm|")
  # As in build_app: a plug-in's dialogs draw GIMP's own pictures, which a shared libgimpwidgets carries on Linux.
  local pictures=; for n in gimp_tool_cursors gimp_color_picker_cursors gimp_icon_pixbufs; do pictures="$pictures -Wl,-u,${n}_get_resource"; done
  in_wasm "$dir" "cd build && export HOSTRUN_ROOT='$dir' && wasixcc -O1 -c ../plugins.c -o ../plugins.o && WASIXCC_RUN_WASM_OPT=yes $libs $pictures ../plugins.o $all -Wl,--start-group $others -Wl,--end-group -lc++ -lc++abi" > "$dir/plink.log" 2>&1 ||
    { first_errors "$dir/plink.log"; return 1; }
  mkdir -p "$PROG_OUT/programs" && cp "$dir/plugins.wasm" "$PROG_OUT/programs/gimp-plugins.wasm" && ship "$PROG_OUT/programs/gimp-plugins.wasm"
}
data () { bash "$HERE_GIMP/data.sh" "$DIST" "$LDEPS" "$PROG_OUT/programs" && site_files "$PROG_OUT/programs/gimp.files"; }
# What a site's "files" names: one folder called usr, so that the program's compiled-in paths hold. The plugin brings the
# fonts, and a site's files cannot name /etc, which GIMP starts without.
site_files () {
  rm -rf "$1"; mkdir -p "$1/usr"
  # The system's settings, which GIMP is configured to read below /usr for this.
  cp -a "$DIST/share" "$DIST/lib" "$DIST/etc" "$1/usr/" && rm -rf "$1/usr/share/fonts" "$1/usr/share/fc-cache" "$1/usr/share/fonts.conf"
  # A site's manifest holds about 2,500 files and GIMP's data is more: the old icon theme, the second copy of the keyboard
  # data (the plugin serves one) and MyPaint's brushes are left out, so its MyPaint tool has none.
  rm -rf "$1/usr/share/gimp/3.0/icons/Legacy" "$1/usr/share/X11" "$1/usr/share/mypaint-data"
}
# The steps, which run_recipe of the libraries does not know.
for step in "${@:-fetch}"; do
  case $step in
    fetch) source_tree "$(tree_of)" || exit 1 ;;
    linux | wasm | data) "$step" || exit 1 ;;
    *) echo "unknown step $step" >&2; exit 64 ;;
  esac
done
