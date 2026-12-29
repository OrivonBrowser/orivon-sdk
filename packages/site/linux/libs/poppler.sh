#!/bin/bash
# Poppler 25.03.0 (GPL-2.0-or-later), with its GLib frontend: the library alone, drawing through Cairo. No openjpeg, so a PDF's
# JPEG 2000 pictures are not drawn; no signature back end. Linux uses the system's.
NAME=poppler V=25.03.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/p/poppler/poppler_25.03.0.orig.tar.xz FILE=poppler-25.03.0.tar.xz
SUM=97da4ff88517a6bbd729529f195f85c8d7a0c3bb4a3d57cb0c685cbb052fe837
. "$(dirname "$0")/common.sh"
fetch_step () { source_tree "$(tree_of)"; }
OPTS="-DBUILD_SHARED_LIBS=OFF -DENABLE_UTILS=OFF -DENABLE_CPP=OFF -DENABLE_QT5=OFF -DENABLE_QT6=OFF -DENABLE_GLIB=ON -DENABLE_GOBJECT_INTROSPECTION=OFF -DENABLE_GTK_DOC=OFF -DENABLE_BOOST=OFF -DENABLE_LIBOPENJPEG=none -DENABLE_DCTDECODER=libjpeg -DENABLE_LCMS=OFF -DENABLE_LIBCURL=OFF -DENABLE_LIBTIFF=OFF -DENABLE_NSS3=OFF -DENABLE_GPGME=OFF -DBUILD_GTK_TESTS=OFF -DBUILD_QT5_TESTS=OFF -DBUILD_QT6_TESTS=OFF -DBUILD_CPP_TESTS=OFF -DBUILD_MANUAL_TESTS=OFF -DFONT_CONFIGURATION=fontconfig -DENABLE_UNSTABLE_API_ABI_HEADERS=OFF"
linux () { built linux; }
wasm () { need wasm zlib freetype fontconfig cairo glib libjpeg-turbo libpng && cmake_wasm_build $OPTS; }
test_linux () { :; }
test_host () { :; }
run_recipe "$@"
