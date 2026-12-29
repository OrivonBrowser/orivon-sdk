#!/bin/bash
# What a program may ask of Qt beyond the widgets: the SQL module with its SQLite driver (Qt's own copy, public domain) and
# TLS in Qt Network over OpenSSL (openssl.sh). A build of qtbase has both; this adds them to an installation made without,
# compiling those parts alone. qtextra.sh fetch|linux|wasm
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtbase 258be19255564aa3a018caf1ddee31d1a79fce820125f2c02e6931db0203f853; }
TARGETS="Sql QSQLiteDriverPlugin QSQLiteDriverPlugin_init Network QTlsBackendOpenSSLPlugin QTlsBackendOpenSSLPlugin_init QTlsBackendCertOnlyPlugin QTlsBackendCertOnlyPlugin_init"
# some <linux|wasm> <prefix> <configure command prefix> <option>...
some () {
  local side=$1 prefix=$2 before=$3 dir=$OUT/qtextra-$1; shift 3
  mkdir -p "$dir"; [ "$side" = linux ] || cross_toolchain "$dir"; own "$dir" "$prefix"
  sandbox "$dir" sh -c "$before; cmake -S '$OUT/src/qtbase' -B build -G Ninja $QT_OPTS $QTBASE_OPTS -DCMAKE_INSTALL_PREFIX='$prefix' $* > configure.log 2>&1 && nice ninja -C build -j$JOBS $TARGETS > make.log 2>&1 && : > install.log && for each in src/sql src/plugins/sqldrivers src/network src/plugins/tls; do cmake --install build/\$each >> install.log 2>&1 || exit 1; done && for each in Qt6Sql Qt6Network; do cp build/lib/cmake/\$each/*Dependencies.cmake '$prefix'/lib/cmake/\$each/ && { [ ! -f build/lib/cmake/\$each/\${each}Plugins.cmake ] || cp build/lib/cmake/\$each/\${each}Plugins.cmake '$prefix'/lib/cmake/\$each/; } || exit 1; done" ||
    first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"
}
linux () { fetch_source; some linux "$QT_HOST" "export CCACHE_DIR='$CCACHE_DIR'" -DINPUT_opengl=es2 "-DCMAKE_PREFIX_PATH='$QT_HOST'"; }
wasm () {
  fetch_source
  local dir=$OUT/qtextra-wasm; mkdir -p "$dir"; cross_toolchain "$dir"
  some wasm "$DEPS/eh" "$(cross_env "$dir")" -DCMAKE_TOOLCHAIN_FILE="'$dir/toolchain.cmake'" "-DQT_HOST_PATH='$QT_HOST'" "-DCMAKE_PREFIX_PATH='$DEPS/eh'" "-DOPENSSL_ROOT_DIR='$DEPS/eh'" -DQT_QMAKE_TARGET_MKSPEC=linux-orivon-clang -DFEATURE_dbus_linked=ON -DINPUT_opengl=es2
}
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
