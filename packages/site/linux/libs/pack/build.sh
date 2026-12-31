#!/bin/bash
# build.sh <out> [kit base gl libgl vulkan x11 sdl2 sdl3 gtk3 gtk4 qt6 runtime sources]: every download of the Linux windows, from source,
# into <out>: the compiler kit, the library archives, the runtime archive (what a site is given, runtime.sh), the sources of
# the LGPL and GPL libraries (sources.mjs, of the sets named in this run) and their SHA256SUMS. <out>/times.txt says how long each part took.
# ORIVON_LIBS_KINDS (fork, eh; both when unset) builds one kind alone, so that two computers can share the work.
# ORIVON_B names a checkout of the C library, SHIM one of orivon-shim with its node_modules. The work is done under
# ORIVON_LIBS_BUILD (/tmp/orivon-libs-build), a path of no developer's, which the compiler is also told to leave out of
# __FILE__; the archives are checked for it and for every folder of this computer the build read.
set -eu
: "${ORIVON_B:?a checkout of the C library}" "${SHIM:?a checkout of orivon-shim}"
ui=$(cd "$(dirname "$0")/../.." && pwd)
out=${1:?build.sh <out> [set...]}; shift
[ $# != 0 ] || set -- kit base icu gl libgl sdl3 sdl2 vulkan x11 gtk3 gtk4 qt6 runtime sources
mkdir -p "$out"; out=$(cd "$out" && pwd)
export W=${ORIVON_LIBS_BUILD:-/tmp/orivon-libs-build}
mkdir -p "$W/lists" "$W/log" "$W/tmp"
export TMPDIR=$W/tmp
# What one set alone needs is asked of a run that builds it, so that it does not stop hours in.
more=; [ $# != 0 ] || more='cargo rustc dpkg-deb mkfontdir rsync bison'
for set; do case $set in gtk3 | gtk4) more="$more cargo rustc" ;; x11) more="$more dpkg-deb mkfontdir rsync bison" ;; esac; done
for tool in gcc meson ninja cmake pkg-config tclsh wayland-scanner glib-compile-schemas xkbcli gperf xz gdk-pixbuf-pixdata gtk4-encode-symbolic-svg sassc $more; do command -v $tool > /dev/null || { echo "build.sh: $tool is not installed" >&2; exit 1; }; done
# shared-mime-info makes its database with a program of this computer, which reads XML.
pkg-config --exists libxml-2.0 || { echo "build.sh: libxml2-dev is not installed" >&2; exit 1; }

# librsvg, gdk-pixbuf's SVG loader, is in no set but the GTK ones, which build it (it needs cargo on this computer).
export ORIVON_SKIP=librsvg GTK_DEMOS=false ORIVON_NO_TESTS=1 ORIVON_ONLY_MISSING=1
export BW_ROOT=$ORIVON_B BW_TOOLS=${BW_TOOLS:-$W/tools} ORIVON_DEPS=$W/deps JOBS=${JOBS:-2}
[ -x "$BW_TOOLS/bin/wasixcc" ] || bash "$BW_ROOT/scripts/toolchain.sh" > "$W/log/toolchain.log" 2>&1
install -m 755 "$BW_ROOT/scripts/wasixcc" "$BW_TOOLS/bin/wasixcc"; cp "$BW_TOOLS/bin/wasixcc" "$BW_TOOLS/bin/wasix++"
printf '%s=%s\n' "$W" /usr/src/build "$BW_ROOT" /usr/src/orivon-libc "$BW_TOOLS" /usr/src/tools > "$BW_TOOLS/prefix-map"
. "$BW_ROOT/scripts/env.sh"
export WASIXCC_SYSROOT_PREFIX=$BW_ROOT/build/sysroots
# The recipes read the C library and the sources they fetch under the work folder.
for name in b; do [ -e "$W/$name" ] || ln -s "$BW_ROOT" "$W/$name"; done
export BLIB=$BW_ROOT LIBC_REPO=$BW_ROOT ORIVON_C=$BW_ROOT
[ "$(id -u)" != 0 ] || chmod 755 "$W"

step () { # step <name> <command>...
  local name=$1 start; shift; start=$(date +%s)
  echo "== $name"
  if ! "$@" > "$W/log/$name.log" 2>&1 < /dev/null; then echo "build.sh: $name failed; $W/log/$name.log ends:" >&2; tail -30 "$W/log/$name.log" >&2; exit 1; fi
  printf '%s %s s\n' "$name" $(($(date +%s) - start)) | tee -a "$out/times.txt"
  # A build tree is several times what it installs, and the next part needs the room.
  # Only the trees of this kind: the other one may still be building in its own.
  [ -n "${ORIVON_LIBS_KEEP:-}" ] || find ${trees:?}  -mindepth 1 -maxdepth 2 -type d \( -name '*-wasm' -o -name '*-linux' -o -name ccache \) -prune -exec rm -rf {} + 2> /dev/null || true
}
# A set packed over a prefix that already holds sets it does not build on leaves their files out: a list from before a set
# is kept across runs (first), so whatever another set installed or changed since then would count as this one's. What a
# set shares with another of its own kind (pulse for SDL, librsvg for GTK) is named in <keep list> and stays.
without_others () { # without_others <set> <kind> <after list> [keep list]
  local other needs=base
  case $1 in libgl | sdl2 | sdl3 | gtk3 | gtk4 | qt6) needs='base gl' ;; esac
  for other in "$out"/orivon-linux-libs-*-"$2".tar.xz; do
    [ -f "$other" ] || continue
    case " $needs $1 " in *" $(basename "$other" "-$2.tar.xz" | sed 's/^orivon-linux-libs-//') "*) continue ;; esac
    tar -tf "$other" | sed 's|^\./||' | grep -v '/$\|^licenses/\|^set-'
  done | awk -v keep="${4:+$W/lists/$4}" '
    BEGIN { while (keep != "" && (getline line < keep) > 0) { p=substr(line, 67); sub(/^\.\//, "", p); kept[p]=1 } }
    FILENAME == "-" { theirs[$0]=1; next }
    { p=substr($0, 67); sub(/^\.\//, "", p); if (!(p in theirs) || p in kept) print }' - "$W/lists/$3" > "$W/lists/$3.own"
  mv "$W/lists/$3.own" "$W/lists/$3"
}
snap () { mkdir -p "$W/deps/$1"; sh "$ui/libs/pack/sums.sh" "$W/deps/$1" > "$W/lists/$2"; }
# A set's list from before it, for a run over a work folder that already holds some of it. Where a part stopped, the list
# of the run that began the set is kept: one taken now would hold what that part installed, and the archive would lack it.
# Where the set was packed already, the list is taken again without the files of its archive: the old one would give it
# every set built since.
first () { # first <kind> <list> [set]
  local archive=$out/orivon-linux-libs-${3:-none}-$1.tar.xz
  if [ ! -f "$W/lists/$2" ]; then snap "$1" "$2"
  elif [ -f "$archive" ]; then
    snap "$1" "$2"
    tar -tf "$archive" | sed 's|^\./||' | awk 'FILENAME == "-" { own[$0]=1; next } { p=substr($0, 67); sub(/^\.\//, "", p); if (!(p in own)) print }' - "$W/lists/$2" > "$W/lists/$2.own"
    mv "$W/lists/$2.own" "$W/lists/$2"
  fi
}
pack () { # pack <set> <kind> <before list> <after list>
  # Both kinds add to the same SHA256SUMS.
  # The Rust a set holds (librsvg) names the folders its standard library was compiled in, on the release's own computer.
  flock "$out/.sums" node "$ui/libs/pack/pack.mjs" "$1" "$2" --prefix "$W/deps/$2" ${3:+--before "$W/lists/$3"} --after "$W/lists/$4" --out "$out" --sources "$W/build/$2/dl" --root /home/runner
}
# One step a call: some recipes take only the first step they are given.
recipe () { local kind=$1 name=$2 one; shift 2; [ $# != 0 ] || set -- wasm; for one; do KIND=$kind bash "$ui/libs/$name.sh" "$one" || return 1; done; }

# Qt asks for position-independent code, which takes the sysroot of the pic build.
trees=$W/build/none
[ -d "$BW_ROOT/build/sysroots/sysroot" ] && [ -d "$BW_ROOT/build/sysroots/sysroot-exnref-ehpic" ] || step sysroots bash "$BW_ROOT/libc/dev.sh" eh fork pic

gl () { # gl <kind>: libEGL and libGLESv2, then epoxy again so that it requires EGL
  bash "$ui/gpu/gl/build.sh" "$1" "$W/deps/$1" && rm -f "$W/deps/$1/.built/libepoxy" && recipe "$1" libepoxy fetch wasm
}
libgl () { # libgl <kind>: desktop OpenGL by gl4es, then GLU over it
  recipe "$1" gl4es fetch wasm && recipe "$1" glu fetch wasm && recipe "$1" freeglut fetch wasm
}
vulkan () { bash "$ui/gpu/vk/build.sh" "$1" "$W/deps/$1"; }
icu () { recipe "$1" icu fetch wasm; }
# The X libraries, Motif, and the server with what it starts from. x11-apps and xterm are programs, not for a set.
x11 () {
  ORIVON_SKIP="x11-apps xterm" bash "$ui/libs/x11-all.sh" fetch wasm && recipe fork motif fetch wasm
}
x11_server () { recipe fork xwayland fetch wasm && bash "$ui/libs/x11-merge.sh" "$W/deps/fork"; }
base () { # base <kind>
  # The list of file types needs GLib, which the build with exceptions has not.
  ORIVON_SKIP="$ORIVON_SKIP$([ "$1" != eh ] || echo ' shared-mime-info')" bash "$ui/libs/all.sh" "$1" fetch wasm || return 1
  # libdbus for programs with C++ exceptions: Qt's portals speak through it.
  [ "$1" != eh ] || recipe eh dbus fetch wasm
}
# Tools that open a window or deploy to a phone are 25 MB each and no build runs them. Qt's CMake files refuse to load where
# one is missing, so a script that says so stands in each place.
slim_qt_host () { # slim_qt_host <host/linux-x64>
  local name
  for name in qml qmleasing svgtoqml qmltestrunner linguist qmldom androiddeployqt androiddeployqt6 androidtestrunner; do
    [ ! -f "$1/bin/$name" ] || printf '#!/bin/sh\necho "orivon-sdk: %s of Qt is not in this set" >&2\nexit 1\n' "$name" > "$1/bin/$name"
  done
  find "$1/bin" "$1/libexec" -type f -exec sh -c 'for f; do [ "$(head -c 4 "$f" | tail -c 3)" != ELF ] || strip --strip-unneeded "$f"; done' sh {} +
}
# Qt's own qmake scripts name this computer's Qt where it was built; in the set it is host/linux-x64 beside them.
qmake_of_set () { # qmake_of_set <eh>
  local name
  for name in qmake qmake6 qtpaths qtpaths6; do
    [ -f "$1/bin/$name" ] || continue
    printf '#!/bin/sh\nhere=$(cd "$(dirname "$0")" && pwd)\nexec "$here/../host/linux-x64/bin/%s" -qtconf "$here/target_qt.conf" "$@"\n' "${name%6}" > "$1/bin/$name"
  done
  sed -i -e 's|^HostPrefix=.*|HostPrefix=../host/linux-x64|' -e 's|^HostData=.*|HostData=../..|' "$1/bin/target_qt.conf"
  # The recipes' mkspec names the toolchain's own drivers; a developer has the kit's.
  local spec=$1/mkspecs/linux-orivon-clang/qmake.conf
  [ ! -f "$spec" ] || sed -i -e 's|wasixcc|orivon-cc|g' -e 's|wasix++|orivon-c++|g' -e 's|llvm-ar|orivon-ar|g' -e 's|llvm-ranlib|orivon-ranlib|g' "$spec"
  # linux-clang's link line names a g++ to imitate, which the kit's driver would take for a file.
  [ ! -f "$spec" ] || echo 'QMAKE_LFLAGS -= -ccc-gcc-name g++' >> "$spec"
}
qt () {
  recipe eh openssl fetch wasm && recipe eh qtbase fetch linux wasm && recipe eh qtshadertools fetch linux wasm && recipe eh qtsvg fetch linux wasm \
    && recipe eh qtimageformats fetch wasm && recipe eh qtdeclarative fetch linux wasm && recipe eh qtwayland fetch linux wasm && recipe eh qttools fetch linux || return 1
  # moc, rcc and uic of this computer go with the libraries they belong to.
  local host=$W/deps/eh/host/linux-x64; mkdir -p "$host/lib"
  local d; for d in bin libexec mkspecs metatypes modules lib/cmake; do [ ! -d "$W/build/qt/host/$d" ] || cp -a "$W/build/qt/host/$d" "$host/$(dirname $d)/"; done
  slim_qt_host "$host"
  qmake_of_set "$W/deps/eh"
}

kit () {
  # The kit builds in a folder of its own: nothing of the kinds to clean when it ends.
  trees=$W/build/kit
  step kit env ORIVON_LIBS_BUILD= bash "$BW_ROOT/libc/kit/make.sh" "$out" linux-x64
  (cd "$out" && touch SHA256SUMS && flock .sums sh -c 'sha256sum orivon-wasix-*.tar.xz | while read -r sum name; do sed -i "/  $name\$/d" SHA256SUMS; echo "$sum  $name" >> SHA256SUMS; done')
}
one () { # one <set> <kind>
  local set=$1 kind=$2
  case $set in
    base) step base-$kind base $kind; snap $kind base-$kind; without_others base $kind base-$kind; step pack-base-$kind pack base $kind '' base-$kind ;;
    gl | libgl | icu) first $kind before-$set-$kind $set; step $set-$kind $set $kind; snap $kind $set-$kind; without_others $set $kind $set-$kind; step pack-$set-$kind pack $set $kind before-$set-$kind $set-$kind ;;
    vulkan)
      first $kind before-vulkan-$kind vulkan
      step vulkan-headers-$kind env W="$W" ORIVON_KINDS=$kind ORIVON_LIBS_DL="$W/build/$kind/dl" bash "$ui/libs/vulkan-headers.sh"
      step vulkan-$kind vulkan $kind; snap $kind vulkan-$kind; without_others vulkan $kind vulkan-$kind; step pack-vulkan-$kind pack vulkan $kind before-vulkan-$kind vulkan-$kind ;;
    x11) first fork before-x11 x11; step x11 x11; step x11-server x11_server; snap fork x11; without_others x11 fork x11; step pack-x11 pack x11 fork before-x11 x11 ;;
    sdl3 | sdl2)
      [ -f "$W/lists/pulse" ] || { first fork before-pulse; step pulse recipe fork pulse wasm; snap fork pulse; }
      first fork before-$set $set; step $set recipe fork $set wasm
      # The libraries a game asks for beside SDL 2: images, fonts and mixing.
      [ $set != sdl2 ] || for add in sdl2-image sdl2-ttf sdl2-mixer sdl2-net; do step $add recipe fork $add wasm; done
      snap fork after-$set
      # Sound is in both SDL sets: what pulse.sh wrote counts as new in each.
      comm -23 <(sort "$W/lists/before-$set") <(comm -23 <(sort "$W/lists/pulse") <(sort "$W/lists/before-pulse")) > "$W/lists/own-$set"
      comm -23 <(sort "$W/lists/pulse") <(sort "$W/lists/before-pulse") > "$W/lists/shared-$set"
      without_others $set fork after-$set shared-$set
      step links-$set bash "$ui/libs/pack/links.sh" $set "$W/deps/fork"
      step pack-$set pack $set fork own-$set after-$set ;;
    gtk3 | gtk4)
      # GTK 4 reads libdrm's headers while it is built: a library installed before the list is taken is not its set's.
      [ $set != gtk4 ] || step libdrm recipe fork libdrm fetch wasm
      [ -f "$W/lists/rsvg" ] || { first fork before-rsvg; step librsvg recipe fork librsvg fetch wasm; snap fork rsvg; }
      first fork before-$set $set; step $set recipe fork $set fetch wasm; snap fork after-$set
      # The SVG loader is in both GTK sets: what librsvg.sh wrote counts as new in each.
      comm -23 <(sort "$W/lists/before-$set") <(comm -23 <(sort "$W/lists/rsvg") <(sort "$W/lists/before-rsvg")) > "$W/lists/own-$set"
      comm -23 <(sort "$W/lists/rsvg") <(sort "$W/lists/before-rsvg") > "$W/lists/shared-$set"
      without_others $set fork after-$set shared-$set
      step links-$set bash "$ui/libs/pack/links.sh" $set "$W/deps/fork"
      step pack-$set pack $set fork own-$set after-$set ;;
    runtime) step runtime bash "$ui/libs/pack/runtime.sh" "$out" ;;
    qt6) first eh before-qt6 qt6; step qt6 qt; snap eh after-qt6; without_others qt6 eh after-qt6; step pack-qt6 pack qt6 eh before-qt6 after-qt6 ;;
  esac
}

# The sets of the two kinds have a prefix each, so they are built side by side, and the kit beside both.
forks=(); ehs=(); wants_kit=; wants_runtime=; wants_sources=; named=()
for set in "$@"; do
  case $set in
    kit) wants_kit=1 ;;
    base | icu | gl | libgl | vulkan) forks+=("$set"); ehs+=("$set") ;;
    qt6) ehs+=("$set") ;;
    x11 | sdl2 | sdl3 | gtk3 | gtk4) forks+=("$set") ;;
    runtime) wants_runtime=1 ;;
    sources) wants_sources=1 ;;
    *) echo "build.sh: no set $set" >&2; exit 64 ;;
  esac
  case $set in kit | runtime | sources) ;; *) named+=("$set") ;; esac
done
# The runtime is made of what the other parts of the fork build installed.
[ -z "$wants_runtime" ] || forks+=(runtime)
case ${ORIVON_LIBS_KINDS:-fork eh} in
  fork) ehs=() ;;
  eh) forks=() ;;
  'fork eh' | 'eh fork') ;;
  *) echo "build.sh: ORIVON_LIBS_KINDS is fork or eh, not $ORIVON_LIBS_KINDS" >&2; exit 64 ;;
esac
of_kind () { # of_kind <kind> <set>...
  local kind=$1 set; shift
  if [ $kind = fork ]; then trees="$W/build/fork $W/build/pulse $W/build/sdl"; else trees="$W/build/eh $W/build/qt"; fi
  for set; do one "$set" $kind; done
}
trees=$W/build/fork; mkdir -p "$W/build"/{fork,eh,pulse,sdl,qt}
pids=()
[ -z "$wants_kit" ] || { kit & pids+=($!); }
# The first fork build of base also makes the programs of this computer that both kinds use: eh waits for it.
if [ "${forks[0]:-}" = base ]; then of_kind fork base; forks=("${forks[@]:1}"); fi
if [ ${#ehs[@]} != 0 ]; then
  # Qt's own build is the longest: the small eh sets after it in the order given stay after it.
  of_kind eh "${ehs[@]}" & pids+=($!)
fi
[ ${#forks[@]} = 0 ] || { of_kind fork "${forks[@]}" & pids+=($!); }
broken=0
for pid in "${pids[@]}"; do wait "$pid" || broken=1; done
[ $broken = 0 ] || { echo "build.sh: a part failed, see above" >&2; exit 1; }
if [ -n "$wants_sources" ]; then
  [ ${#named[@]} != 0 ] || named=(base gl libgl vulkan x11 sdl2 sdl3 gtk3 gtk4 qt6)
  trees=$W/build/none; step sources node "$ui/libs/pack/sources.mjs" "$out" "${named[@]}" --dl "$W/build/dl"
fi

# Nothing of this computer may be in an archive: a run whose archives name one fails.
start=$(date +%s); failed=0
archives=("$out"/orivon-linux-libs-*.tar.xz)
for one in "$out"/orivon-linux-runtime*.tar.xz; do [ ! -f "$one" ] || archives+=("$one"); done
node "$ui/libs/pack/check-paths.mjs" "${archives[@]}" --root "$W" --root "$BW_ROOT" --root "$BW_TOOLS" --root "$ui" --root "$HOME" > "$out/paths.txt" || failed=1
printf 'check %s s\n' $(($(date +%s) - start)) >> "$out/times.txt"
ls -l "$out"; cat "$out/times.txt"
[ $failed = 0 ] || { cat "$out/paths.txt" >&2; exit 1; }
# An object no engine would compile makes a program that never starts.
node "$ui/libs/pack/check-valid.mjs" "${archives[@]}"
