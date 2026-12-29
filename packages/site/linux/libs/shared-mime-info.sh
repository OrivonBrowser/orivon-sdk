#!/bin/bash
# shared-mime-info 2.4: the MIME database at /usr/share/mime. GPL-2.0-or-later data: ship it with its licence.
NAME=shared-mime-info V=2.4 URL=http://archive.ubuntu.com/ubuntu/pool/main/s/shared-mime-info/shared-mime-info_2.4.orig.tar.bz2 FILE=shared-mime-info-2.4.tar.bz2
SUM=32dc32ae39ff1c1bf8434dd3b36770b48538a1772bc0298509d034f057005992
. "$(dirname "$0")/common.sh"
linux () { need linux glib && meson_linux_build -Dbuild-tools=true -Dupdate-mimedb=true -Dbuild-tests=false; }
wasm () { need linux glib && meson_data_build -Dupdate-mimedb=true -Dbuild-tests=false; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
