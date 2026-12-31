# Sourced by the Qt recipes (qtbase.sh, qtshadertools.sh, qtdeclarative.sh, qtwayland.sh, qtsvg.sh). Qt 6.8 LTS from
# the project's sources, LGPL parts only, built twice with one set of options: for this computer (the reference, whose
# moc, rcc, uic, qsb and qtwaylandscanner also serve the second build) and with the C library for wasm32 (kind eh).
# Needs scripts/env.sh of the C library sourced, LIBC_REPO naming its checkout (default $W/b) and SHIM naming the host.
# Installs: $QT_HOST (this computer) and $DEPS/eh. Build trees: $PROG_OUT.
: "${W:=$PWD}"; LIBC_REPO=${LIBC_REPO:-$W/b}
PROG_OUT=${PROG_OUT:-$W/build/qt}
. "$LIBC_REPO/libc/orivon/programs/lang-glib/common.sh"
RECIPES=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# Over the first_errors of the C library, which does not know meson's "ERROR:".
. "$RECIPES/source.sh"
DEPS=${DEPS:-$W/deps}
# A machine that took Qt with `tools/deps.sh get qt` has the reference and its tools beside the libraries.
QT_HOST=${QT_HOST:-$([ -x "$DEPS/qt-host/libexec/moc" ] && echo "$DEPS/qt-host" || echo "$OUT/host")}
JOBS=${JOBS:-3}
QT_V=6.8.6
export CCACHE_DIR=${CCACHE_DIR:-$OUT/ccache}
mkdir -p "$DEPS/eh" "$QT_HOST" "$OUT/deps"
own "$DEPS/eh" "$QT_HOST"
# Given to the sandbox's user once: builds running side by side remove files in it while chown walks them.
[ -d "$CCACHE_DIR" ] || { mkdir -p "$CCACHE_DIR"; own "$CCACHE_DIR"; }

# qt_fetch <module> <sha256>: the tagged source, unpacked under $OUT/src/<module> once.
qt_fetch () {
  local m=$1 file=$OUT/dl/$1-everywhere-$QT_V.tar.gz
  [ -f "$file" ] || curl -sSfL --retry 3 --max-time 900 -o "$file" "https://codeload.github.com/qt/$m/tar.gz/refs/tags/v$QT_V-lts-lgpl"
  echo "$2  $file" | sha256sum -c - > /dev/null
  [ -f "$OUT/src/$m/.done" ] && return 0
  rm -rf "$OUT/src/$m"; mkdir -p "$OUT/src/$m"; tar xzf "$file" -C "$OUT/src/$m" --strip-components=1
  local p; for p in "$RECIPES/patches/$m"/*.patch; do [ ! -f "$p" ] || patch -s -d "$OUT/src/$m" -p1 < "$p"; done
  # The mkspec of this system: Linux's, with the compiler of the C library.
  [ "$m" != qtbase ] || cp -a "$RECIPES/qt/linux-orivon-clang" "$OUT/src/qtbase/mkspecs/"
  touch "$OUT/src/$m/.done"; chmod -R a+rX "$OUT/src/$m"
}

# What both builds are configured with: Qt's own copies of HarfBuzz, PCRE and the rest, no X11. FreeType, PNG and zlib
# are the system's: fontconfig links FreeType, so a second copy inside Qt would be the same names twice.
QT_OPTS="-DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DQT_BUILD_EXAMPLES=OFF -DQT_BUILD_TESTS=OFF \
 -DCMAKE_C_COMPILER_LAUNCHER=ccache -DCMAKE_CXX_COMPILER_LAUNCHER=ccache"
QTBASE_OPTS="-DFEATURE_system_freetype=ON -DFEATURE_system_harfbuzz=OFF -DFEATURE_system_png=ON -DFEATURE_system_jpeg=OFF \
 -DFEATURE_system_pcre2=OFF -DFEATURE_system_zlib=ON -DFEATURE_system_doubleconversion=OFF -DFEATURE_system_libb2=OFF \
 -DFEATURE_glib=OFF -DFEATURE_icu=OFF -DFEATURE_xcb=OFF -DFEATURE_xlib=OFF -DFEATURE_openssl=ON -DFEATURE_openssl_linked=ON -DFEATURE_sql=ON -DFEATURE_sql_sqlite=ON -DFEATURE_system_sqlite=OFF \
 -DFEATURE_cups=OFF -DFEATURE_libudev=OFF -DFEATURE_libinput=OFF -DFEATURE_eglfs=OFF -DFEATURE_linuxfb=OFF \
 -DFEATURE_kms=OFF -DFEATURE_vkgen=OFF -DFEATURE_vulkan=OFF -DFEATURE_zstd=OFF -DFEATURE_brotli=OFF -DFEATURE_gssapi=OFF \
 -DFEATURE_libproxy=OFF -DFEATURE_backtrace=OFF -DFEATURE_slog2=OFF -DFEATURE_journald=OFF -DFEATURE_syslog=OFF \
 -DFEATURE_fontconfig=ON -DFEATURE_dbus=ON -DQT_QPA_DEFAULT_PLATFORM=wayland -DQT_QPA_PLATFORMS='wayland;offscreen'"

# native <module> <option>...: configured, built and installed into $QT_HOST with this computer's compiler.
native () {
  local m=$1 dir=$OUT/$1-linux; shift
  mkdir -p "$dir"; own "$dir"
  sandbox "$dir" sh -c "export CCACHE_DIR='$CCACHE_DIR'; cmake -S '$OUT/src/$m' -B build -G Ninja $QT_OPTS -DCMAKE_PREFIX_PATH='$QT_HOST' -DCMAKE_INSTALL_PREFIX='$QT_HOST' $* > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1 && cmake --install build > install.log 2>&1" ||
    first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"
}

# The toolchain file of the builds with the C library.
cross_toolchain () { # cross_toolchain <folder>
  wasm_env_file
  cat > "$1/toolchain.cmake" <<EOF
set(CMAKE_SYSTEM_NAME Linux)
set(CMAKE_SYSTEM_PROCESSOR wasm32)
# wasm has no run paths, and CMake would refuse to rewrite one at install.
set(CMAKE_SKIP_RPATH ON)
set(CMAKE_BUILD_WITH_INSTALL_RPATH ON)
set(CMAKE_C_COMPILER $(command -v wasixcc))
set(CMAKE_CXX_COMPILER $(command -v wasix++))
set(CMAKE_AR $(command -v llvm-ar))
set(CMAKE_RANLIB $(command -v llvm-ranlib))
set(CMAKE_CROSSCOMPILING_EMULATOR $HERE/hostrun)
set(CMAKE_FIND_ROOT_PATH $DEPS/eh)
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY BOTH)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE BOTH)
set(CMAKE_FIND_ROOT_PATH_MODE_PACKAGE BOTH)
set(CMAKE_EXE_LINKER_FLAGS_INIT "-L$DEPS/eh/lib")
set(CMAKE_C_FLAGS_INIT "-I$DEPS/eh/include -DORIVON_NO_FORK")
set(CMAKE_CXX_FLAGS_INIT "-I$DEPS/eh/include -DORIVON_NO_FORK")
set(THREADS_PREFER_PTHREAD_FLAG ON)
EOF
  # CMake's find modules name one archive: what the static libraries need in turn goes last on every link.
  # Only what is built: libtorrent, for one, needs none of these.
  local last="" one
  for one in expat freetype png16 z; do [ ! -f "$DEPS/eh/lib/lib$one.a" ] || last="$last -l$one"; done
  [ ! -f "$DEPS/eh/lib/libwayland-client.a" ] || last="-lwayland-client -lffi $last"
  [ ! -f "$DEPS/eh/lib/libEGL.a" ] || last="-lGLESv2 $last"
  cat >> "$1/toolchain.cmake" <<EOF
set(CMAKE_C_STANDARD_LIBRARIES_INIT "$last")
set(CMAKE_CXX_STANDARD_LIBRARIES_INIT "$last")
EOF
}

# The environment of a build with the C library inside the sandbox: kind eh.
cross_env () {
  # The libraries keep their protocol tables to themselves: scanner/wayland-scanner says why.
  echo ". '$OUT/wasm-env.sh'; export ORIVON_LIB=qt6 PATH='$RECIPES/scanner':\$PATH WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no CCACHE_DIR='$CCACHE_DIR' HOSTRUN_ROOT='$1' SHIM='$SHIM' PKG_CONFIG_LIBDIR='$DEPS/eh/lib/pkgconfig:$DEPS/eh/share/pkgconfig:$LIBC_REPO/build/sysroots/sysroot-exnref-eh/lib/wasm32-wasi/pkgconfig'; unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS"
}

# cross <module> <option>...: the same, with the C library, into $DEPS/eh.
cross () {
  local m=$1 dir=$OUT/$1-wasm; shift
  mkdir -p "$dir"; cross_toolchain "$dir"; own "$dir"
  sandbox "$dir" sh -c "$(cross_env "$dir"); cmake -S '$OUT/src/$m' -B build -G Ninja $QT_OPTS -DCMAKE_TOOLCHAIN_FILE='$dir/toolchain.cmake' -DQT_HOST_PATH='$QT_HOST' -DCMAKE_PREFIX_PATH='$DEPS/eh' -DCMAKE_INSTALL_PREFIX='$DEPS/eh' $* > configure.log 2>&1 && nice ninja -C build -j$JOBS > make.log 2>&1 && cmake --install build > install.log 2>&1" ||
    first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"
}
# Run as `recipe.sh fetch|linux|wasm|test-linux|test-host`.
steps_qt () { if [ "${1:-}" = fetch ]; then fetch_source; else steps "$@"; fi; }

# libdbus without fork(): see qt/nofork.c.
dbus_without_fork () {
  [ -f "$DEPS/eh/lib/libdbus-1.a" ] || return 0
  local dir=$OUT/nofork; mkdir -p "$dir"; wasm_env_file; cp "$RECIPES/qt/nofork.c" "$dir/"; own "$dir"
  in_wasm "$dir" "export WASIXCC_WASM_EXCEPTIONS=yes; wasixcc -O2 -c nofork.c -o nofork.o" && llvm-ar rs "$DEPS/eh/lib/libdbus-1.a" "$dir/nofork.o"
}
