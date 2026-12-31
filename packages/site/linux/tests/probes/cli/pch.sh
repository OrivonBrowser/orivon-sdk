#!/bin/sh
# pch.sh <folder>: a Meson, a CMake and a qmake project whose sources share a precompiled header and look at the word before a
# pointer, which has the kit compile them twice; one source names nothing of the header, which only the build system puts in front
# of it. Built by `orivon-sdk build` as a developer builds them. SDK names orivon-sdk.js.
set -u
mkdir -p "$1"; cd "$1" || exit 1
one () { # one <name> <build file> <its text> [set]
  rm -rf "$1"; mkdir -p "$1/inc" # Meson wants the header in a folder of its own.
  printf '#include <stdlib.h>\nstruct own { int n; };\n' > "$1/inc/h.h"
  printf 'unsigned before (unsigned *p) { struct own o = { EXIT_SUCCESS }; return p[-sizeof (int) / 4u] + o.n; }\n' > "$1/f.c"
  printf 'unsigned before (unsigned *);\nint main (void) { unsigned a[2] = { 7, 1 }; return before (a + 1) == 7 ? EXIT_SUCCESS : EXIT_FAILURE; }\n' > "$1/a.c"
  printf '%s\n' "$3" > "$1/$2"
  printf '{ "name": "%s", "version": "1.0.0", "private": true, "type": "module" }\n' "$1" > "$1/package.json"
  printf '{ "orivonApiVersion": 0, "id": "test.orivon.pch.%s", "name": "%s", "version": "1.0.0", "entry": "index.html", "capabilities": {}, "linux": { "build": { "libs": ["%s"] } } }\n' "$1" "$1" "${4:-base}" > "$1/orivon.json"
  if (cd "$1" && node "$SDK" build) > "$1.log" 2>&1; then echo "ok pch.$1"; else echo "not ok pch.$1 $(grep -m1 -E 'error:|problem' "$1.log")"; fi
}
one meson meson.build "project('meson', 'c')
executable('meson', 'a.c', 'f.c', c_pch: 'inc/h.h')"
one cmake CMakeLists.txt 'cmake_minimum_required(VERSION 3.16)
project(cmake C)
add_executable(cmake a.c f.c)
target_precompile_headers(cmake PRIVATE inc/h.h)'
one qmake qmake.pro 'QT -= gui core
CONFIG += precompile_header
TARGET = qmake
SOURCES = a.c f.c
PRECOMPILED_HEADER = inc/h.h' qt6
