#!/bin/bash
# Qt Linguist's tools from qttools 6.8 (GPL-3.0 with the Qt exception): lrelease and its like, for this computer only,
# run while a program is built and never linked into one. qttools.sh fetch|linux
. "$(dirname "$0")/qt-common.sh"
fetch_source () { qt_fetch qttools ad2d11ddff455575d349406bae579968f412d85e8fe37a00bd9a15f490e7245f; }
linux () {
  fetch_source
  native qttools -DFEATURE_assistant=OFF -DFEATURE_designer=OFF -DFEATURE_distancefieldgenerator=OFF -DFEATURE_kmap2qmap=OFF \
    -DFEATURE_pixeltool=OFF -DFEATURE_qdbus=OFF -DFEATURE_qtattributionsscanner=OFF -DFEATURE_qtdiag=OFF -DFEATURE_qtplugininfo=OFF -DFEATURE_qdoc=OFF -DFEATURE_clang=OFF -DCMAKE_DISABLE_FIND_PACKAGE_Clang=ON -DCMAKE_DISABLE_FIND_PACKAGE_WrapLibClang=ON
}
wasm () { :; }
test_linux () { :; }
test_host () { :; }
steps_qt "$@"
