#!/bin/bash
# tests.sh linux|host [build|run] [tst_name...]: qtbase's own tests, built from the same tree against each of the two
# installations, run with the offscreen platform and one font configuration (tests/qt/fonts.conf), so that both draw
# with the same fonts. A result line a program: name, then Qt Test's totals. Results in $OUT/tests-<side>/result.
. "$(dirname "$0")/../qt-common.sh"
side=$1 what=${2:-all}; shift; [ $# = 0 ] || shift
TESTS=${*:-tst_qstring tst_qobject tst_qthread tst_qpainter tst_qwindow tst_qapplication tst_qwidget tst_qpushbutton \
  tst_qlineedit tst_qcombobox tst_qcheckbox tst_qradiobutton tst_qslider tst_qspinbox tst_qtabwidget tst_qlistview \
  tst_qtreeview tst_qtableview tst_qmainwindow tst_qmenu tst_qdialog tst_qlabel tst_qgridlayout tst_qboxlayout \
  tst_qstyle tst_qplaintextedit tst_qtextedit tst_qscrollarea tst_qsplitter tst_qtoolbar tst_qmessagebox}
dir=$OUT/tests-$side
# The fonts and their configuration as both sides see them, and, for the host, what a program sees as `/`: the sources
# are linked at the path the build compiled into the tests, so that they find their data.
stage () {
  mkdir -p "$dir/tmp" "$dir/home"; cp "$RECIPES/../tests/qt/fonts.conf" "$dir/fonts.conf"
  if [ $side = host ]; then
    local root=$dir/root
    mkdir -p "$root$DEPS/eh/plugins" "$root/tmp" "$root/usr/share/fonts/truetype/dejavu" "$root/etc/fonts" "$root/run/user/1000" "$root$OUT/src" "$root$dir"
    cp /usr/share/fonts/truetype/dejavu/*.ttf "$root/usr/share/fonts/truetype/dejavu/"
    cp "$dir/fonts.conf" "$root/etc/fonts/fonts.conf"
    cp -a /usr/share/X11 "$root/usr/share/" 2> /dev/null || true
    [ -d "$root$OUT/src/qtbase" ] || cp -al "$OUT/src/qtbase" "$root$OUT/src/"
    chmod 700 "$root/run/user/1000"
  fi
  own "$dir"
}
# configure_and_build <source> <build folder> <targets>: with the installation of this side.
configure_and_build () {
  local src=$1 out=$2; shift 2
  local whole= args
  [ "$src" != "$OUT/src/qtbase" ] || whole=-DQT_BUILD_STANDALONE_TESTS=ON
  args="$whole -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache"
  [ $side != linux ] || args="$args -DCMAKE_CXX_STANDARD_LIBRARIES=-lwayland-egl"
  [ $side != host ] || args="$args -DCMAKE_PROJECT_INCLUDE=$RECIPES/qt/fpe.cmake"
  local ninja="nice ninja -C '$out' -j$JOBS -k 0 $*"
  if [ $side = linux ]; then
    sandbox "$dir" sh -c "export CCACHE_DIR='$CCACHE_DIR'; [ -f '$out/build.ninja' ] || '$QT_HOST/bin/qt-cmake' -S '$src' -B '$out' -G Ninja $args > '$out.configure.log' 2>&1; [ -n '$*' ] && $ninja > '$out.make.log' 2>&1" || first_errors "$out.make.log" "$out.configure.log" || true
  else
    cross_toolchain "$dir"; own "$dir"
    sandbox "$dir" sh -c "$(cross_env "$dir/root"); [ -f '$out/build.ninja' ] || cmake -S '$src' -B '$out' -G Ninja $args -DCMAKE_TOOLCHAIN_FILE='$dir/toolchain.cmake' -DQT_HOST_PATH='$QT_HOST' -DCMAKE_PREFIX_PATH='$DEPS/eh' -DQT_QMAKE_TARGET_MKSPEC=linux-orivon-clang > '$out.configure.log' 2>&1; [ -n '$*' ] && $ninja > '$out.make.log' 2>&1" || first_errors "$out.make.log" "$out.configure.log" || true
  fi
}
build () {
  local src=$OUT/src/qtbase have=() alone=() t from
  configure_and_build "$src" "$dir/build"
  local targets; targets=$(ninja -C "$dir/build" -t targets all 2> /dev/null | sed 's/:.*//')
  for t in $TESTS; do if grep -qx "$t" <<< "$targets"; then have+=("$t"); else alone+=("$t"); fi; done
  [ ${#have[@]} = 0 ] || configure_and_build "$src" "$dir/build" "${have[@]}"
  # Qt leaves some tests out of the whole tree of a cross build: their folders are projects of their own.
  for t in "${alone[@]}"; do
    from=$(grep -rlE "qt_internal_add_test\($t( |$)" "$src/tests/auto" --include=CMakeLists.txt | head -1)
    [ -n "$from" ] || { echo "no source for $t"; continue; }
    # Through a project one folder up: Qt's test helpers cannot name an install folder for data beside the project.
    mkdir -p "$dir/alone/$t.project"
    printf '%s\n' 'cmake_minimum_required(VERSION 3.16)' "project(alone_$t LANGUAGES CXX)" \
      'find_package(Qt6BuildInternals REQUIRED COMPONENTS STANDALONE_TEST)' 'set(QT_BUILD_STANDALONE_TESTS ON)' \
      "add_subdirectory($(dirname "$from") test)" > "$dir/alone/$t.project/CMakeLists.txt"
    own "$dir/alone"
    configure_and_build "$dir/alone/$t.project" "$dir/alone/$t" "$t"
  done
}
# one <name>: run alone, with an end.
one () {
  local bin; bin=$(find "$dir/build" "$dir/alone/$1" -type f -name "$1" -perm -u+x 2> /dev/null | head -1)
  [ -n "$bin" ] || { echo "NOBUILD $1"; return; }
  local status=0 envs="QT_QPA_PLATFORM=offscreen QT_QPA_PLATFORMTHEME= LANG=C.UTF-8 XDG_RUNTIME_DIR=/run/user/1000" log=$dir/log/$1.txt
  if [ $side = linux ]; then
    mkdir -p "$dir/run"; own "$dir/run"; chmod 700 "$dir/run"
    sandbox "$dir" sh -c "cd '$(dirname "$bin")' && env $envs XDG_RUNTIME_DIR='$dir/run' FONTCONFIG_FILE='$dir/fonts.conf' HOME='$dir/home' TMPDIR='$dir/tmp' timeout -k 5 600 '$bin' > '$log' 2>&1" || status=$?
  else
    # With the programs the test starts, which its build put beside it.
    cp -r "$(dirname "$bin")/." "$dir/root$dir/"; own "$dir/root$dir"
    sandbox "$dir" sh -c "export PATH='$(dirname "$(command -v node)")':\$PATH SHIM='$SHIM' HOSTRUN_ROOT='$dir/root' HOSTRUN_SECONDS=600 $envs HOME=/tmp TMPDIR=/tmp; cd '$dir/root$dir'; timeout -k 5 620 '$HERE/hostrun' '$dir/root$dir/$1' > '$log' 2>&1" || status=$?
  fi
  echo "$1 exit=$status $(grep -m1 -o 'Totals: .*' "$log" | sed 's/, 0 blacklisted.*//')"
}
run () {
  mkdir -p "$dir/log"; own "$dir/log"; : > "$dir/result"
  local t; for t in $TESTS; do one "$t" | tee -a "$dir/result"; done
}
stage
case $what in build) build ;; run) run ;; all) build; run ;; *) exit 64 ;; esac
