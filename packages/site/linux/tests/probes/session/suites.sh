#!/bin/bash
# suites.sh <out> [peer]: builds what others wrote against the bus with the released kit, from pinned sources: D-Bus's
# dbus-send, dbus-monitor and dbus-test-tool, GLib's gdbus and gio/tests/gdbus-*, libnotify's notify-send (with `peer`, only the three tests of two programs that talk with no bus). Build only:
# run a program with tests/orivon/open.mjs ('{"fs":{}}'), several over one bus with drive.c. A gio test also needs
# --env G_TEST_BUILDDIR=/orivon/app --files <out>/files. A test that stops the bus cannot run: a program cannot.
set -eu
here=$(cd "$(dirname "$0")" && pwd); linux=$(cd "$here/../../.." && pwd); sdk=$linux/../../sdk/bin/orivon-sdk.js
out=$(mkdir -p "${1:?out}" && cd "$1" && pwd); src=$out/src; mkdir -p "$src" "$out/bin" "$out/gio" "$out/files"
get () { # get <file> <sha256> <url> <option of tar>
  [ -f "$src/$1" ] || curl -fsSL --retry 3 -o "$src/$1" "$3"
  echo "$2  $src/$1" | sha256sum -c - > /dev/null
  tar -C "$src" "$4" "$src/$1"
}
get dbus.tar.xz ba1f21d2bd9d339da2d4aa8780c09df32fea87998b73da24f49ab9df1e36a50f http://archive.ubuntu.com/ubuntu/pool/main/d/dbus/dbus_1.14.10.orig.tar.xz -xJf
get glib.tgz 88a95bf56d1e0dec9480081995ebe238e0e51cc6fff687c8724f36fe04d6627f https://codeload.github.com/GNOME/glib/tar.gz/refs/tags/2.82.5 -xzf
get libnotify.tgz 5bcfeff21b6669c009c862e25c42556723f7a46c2c3454fce0fd532ebed715a0 https://codeload.github.com/GNOME/libnotify/tar.gz/refs/tags/0.8.3 -xzf
eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"; export PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR
flags () { orivon-pkg-config --static --cflags --libs "$@"; }

cd "$src/dbus-1.14.10"; : > tools/config.h
tool () { local name=$1; shift; orivon-cc -O1 -I. -Itools -DDBUS_COMPILATION -DDBUS_DISABLE_ASSERT -DHAVE_STRTOLL -DHAVE_STRTOULL -DVERSION='"1.14.10"' -include inttypes.h -include errno.h "$@" -o "$out/bin/$name.wasm" $(flags dbus-1); }
tool dbus-send tools/{dbus-send,dbus-print-message,tool-common}.c
tool dbus-monitor tools/{dbus-monitor,dbus-print-message,tool-common}.c
tool dbus-test-tool tools/{test-tool,dbus-echo,dbus-spam,tool-common}.c
orivon-cc -O1 "$linux/tests/session/host/fds.c" -o "$out/bin/fds.wasm" $(flags dbus-1)
orivon-cc -O1 "$here/drive.c" -o "$out/bin/drive.wasm"

cd "$src/glib-2.82.5/gio"; : > config.h
orivon-cc -O1 -I. -I../glib -DGETTEXT_PACKAGE='"glib20"' -DGLIB_LOCALE_DIR='"/usr/share/locale"' gdbus-tool.c -o "$out/bin/gdbus.wasm" $(flags gio-2.0 gio-unix-2.0)
cd tests
# The tests start a dbus-daemon of their own: the program uses the session's bus instead.
for f in up down stop unset; do echo "void __wrap_g_test_dbus_$f(void *bus) {}"; done > "$out/nodaemon.c"
# Two programs with no bus between them: gdbus-peer wants the code GLib generates for its example.
gdbus-codegen --interface-prefix org.gtk.GDBus.Example.ObjectManager. --c-namespace Example --c-generate-object-manager --c-generate-autocleanup all \
  --generate-c-code gdbus-object-manager-example/objectmanager-gen gdbus-object-manager-example/gdbus-example-objectmanager.xml
one () { # one <test> [more sources]
  local t=$1; shift
  orivon-cc -O1 -I. -I.. -I../.. -I../../glib -I../../../glib-2.82.5/gio -I"$ORIVON_PREFIX/include/glib-2.0/gio" -DG_LOG_DOMAIN='"GLib-GIO"' -DGETTEXT_PACKAGE='"glib20"' \
    "gdbus-$t.c" "$@" gdbus-tests.c gdbus-sessionbus.c test-io-stream.c test-pipe-unix.c "$out/nodaemon.c" -o "$out/gio/$t.wasm" \
    $(flags gio-2.0 gio-unix-2.0 dbus-1) -Wl,--wrap=g_test_dbus_up,--wrap=g_test_dbus_down,--wrap=g_test_dbus_stop,--wrap=g_test_dbus_unset > "$out/gio/$t.build" 2>&1 || echo "FAIL $t"
}
cp file.c "$out/files/"   # gdbus-peer hands over an open file: run it with --env G_TEST_SRCDIR=/orivon/app
peer () { one auth; one peer gdbus-object-manager-example/objectmanager-gen.c; one peer-object-manager; }
if [ "${2:-}" = peer ]; then peer; exit; fi
peer
for t in testserver addresses message serialization error introspection connection names proxy export subscribe method-invocation \
  proxy-well-known-name proxy-unique-name connection-flush threading close-pending bz627724 non-socket sasl connection-slow overflow proxy-threads; do one $t; done
cp "$out/gio/testserver.wasm" "$out/files/gdbus-testserver"; cp "$out/gio/threading.wasm" "$out/files/gdbus-threading"
orivon-cc -O1 -I. -I../.. -I.. gdbus-connection-flush-helper.c -o "$out/files/gdbus-connection-flush-helper" $(flags gio-2.0 gio-unix-2.0)

cd "$src/libnotify-0.8.3/libnotify"; : > ../config.h
sed -e 's/@NOTIFY_VERSION_MAJOR@/0/;s/@NOTIFY_VERSION_MINOR@/8/;s/@NOTIFY_VERSION_MICRO@/3/' notify-features.h.in > notify-features.h
glib-genmarshal --quiet --header --prefix=notify_marshal notify-marshal.list > notify-marshal.h
glib-genmarshal --quiet --body --prefix=notify_marshal notify-marshal.list > notify-marshal.c
{ printf '#pragma once\n#include <glib-object.h>\n'
  glib-mkenums --fhead '' --vprod '' --ftail '' --vhead $'GType @enum_name@_get_type (void);\n#define @ENUMPREFIX@_TYPE_@ENUMSHORT@ (@enum_name@_get_type ())' notification.h notify.h; } > notify-enum-types.h
{ echo '#include "notify.h"'
  glib-mkenums --fhead '' --vhead 'static const GEnumValue @enum_name@_values[] = {' --vprod '  { @VALUENAME@, "@VALUENAME@", "@valuenick@" },' \
    --vtail $'  { 0, NULL, NULL } };\nGType @enum_name@_get_type (void) { static GType t = 0; if (!t) t = g_enum_register_static ("@EnumName@", @enum_name@_values); return t; }' notification.h notify.h; } > notify-enum-types.c
cd ..; orivon-cc -O1 -I. -Ilibnotify -DG_LOG_DOMAIN='"libnotify"' -DVERSION='"0.8.3"' -DGETTEXT_PACKAGE='"libnotify"' \
  libnotify/{notify,notification,notify-marshal,notify-enum-types}.c tools/notify-send.c -o "$out/bin/notify-send.wasm" $(flags gio-2.0 gdk-pixbuf-2.0)
ls "$out/bin" "$out/gio" | grep -c 'wasm$'
