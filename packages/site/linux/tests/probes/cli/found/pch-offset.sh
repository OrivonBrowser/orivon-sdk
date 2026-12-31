#!/bin/sh
# pch-offset.sh <folder>: a file compiled with a precompiled header stops where the kit's compiler compiles it a second time
# (a word before a pointer, which it adds with -fwrapv-pointer): "disabled in precompiled file but is currently enabled".
# On Linux gcc and clang build both. Needs the variables of `orivon-sdk linux env`.
set -eu
cd "$1"
echo '#include <stdlib.h>' > h.h
echo 'unsigned f (unsigned *p) { return p[-sizeof (int) / 4u]; }' > f.c
orivon-cc -O1 -Xclang -emit-pch -x c-header -c h.h -o h.pch
orivon-cc -O1 -c f.c -o plain.o && echo "ok pch.without"
if orivon-cc -O1 -include-pch h.pch -c f.c -o with.o 2> said.txt; then echo "ok pch.with"; else echo "not ok pch.with $(grep -m1 error: said.txt)"; fi
