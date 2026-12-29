#!/bin/bash
# QT_PREFIX=<set> EXAMPLES=<qtdeclarative/examples> OUT=<folder> build-ex.sh <example folders>: each built for wasm, the
# program kept as $OUT/<name>.wasm and the tree removed. L and SDK as in build.sh.
: "${EXAMPLES:?}" "${OUT:?}" "${L:?}" "${SDK:?}"
eval "$(ORIVON_BUILD=eh node $SDK linux env)"; [ -z "${QT_PREFIX:-}" ] || export ORIVON_PREFIX=$QT_PREFIX
E=$EXAMPLES; mkdir -p "$OUT"
for d in "$@"; do
  s=$(echo $d | tr '/' '-'); [ -f $OUT/$s.wasm ] && continue
  b=$OUT/build/$s; rm -rf $b
  if cmake -S $E/$d -B $b -DCMAKE_TOOLCHAIN_FILE=$L/tool/cmake/qt.cmake -DQT_HOST_PATH=$ORIVON_PREFIX/host/linux-x64 -DCMAKE_PROJECT_INCLUDE=$L/tool/cmake/qt-wayland.cmake -DCMAKE_BUILD_TYPE=Release -DPKG_CONFIG_ARGN=--static -DCMAKE_SKIP_RPATH=ON > $OUT/$s.log 2>&1 && timeout 600 cmake --build $b --parallel 2 >> $OUT/$s.log 2>&1; then
    w=$(find $b -maxdepth 3 -type f \( -perm -u+x -o -name '*.wasm' \) -size +1M | grep -v CMakeFiles | head -1)
    if [ -n "$w" ]; then cp "$w" $OUT/$s.wasm; echo "OK $d $(basename $w)"; else echo "NOBIN $d"; fi
  else echo "FAIL $d: $(grep -m2 -iE 'error' $OUT/$s.log | cut -c1-200 | tr '\n' ' ')"; fi
  rm -rf $b
done
echo BUILD DONE
