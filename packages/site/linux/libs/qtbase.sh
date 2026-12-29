#!/bin/bash
# Qt 6.8 LTS qtbase (LGPL-3.0): Core, Gui, Widgets, Network, DBus, PrintSupport, Test and the platform plugins.
# qtbase.sh fetch|linux|wasm|test-linux|test-host [tests]
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qtbase 258be19255564aa3a018caf1ddee31d1a79fce820125f2c02e6931db0203f853; }
linux () { fetch_source; native qtbase $QTBASE_OPTS -DINPUT_opengl=${QT_GL:-es2} ${QT_EXTRA_OPTS:-}; }
wasm () { fetch_source; dbus_without_fork; cross qtbase $QTBASE_OPTS -DQT_QMAKE_TARGET_MKSPEC=linux-orivon-clang -DFEATURE_dbus_linked=ON -DINPUT_opengl=${QT_GL:-es2} ${QT_EXTRA_OPTS:-} ${QT_CROSS_OPTS:-}; }
test_linux () { bash "$RECIPES/qt/tests.sh" linux all "$@"; }
test_host () { bash "$RECIPES/qt/tests.sh" host all "$@"; }
steps_qt "$@"
