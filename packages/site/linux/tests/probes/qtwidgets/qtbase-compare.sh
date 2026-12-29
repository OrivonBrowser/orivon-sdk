#!/bin/bash
# qtbase-compare.sh <qtbase source> <work> <Linux Qt prefix> tst_name...: the same tests built against this computer's Qt
# and run under weston (linux.sh); <work>/linux.txt gets "name passed failed" a test, for those a tab does not pass.
here=$(cd "$(dirname "$0")" && pwd)
src=$1 work=$2 qt=$3; shift 3
for t in "$@"; do
  [ -f "$work/linux/$t.wasm" ] || bash "$here/qtbase-tests.sh" "$src" "$work/linux" linux "$qt" -- "$t" >> "$work/linux-build.log" 2>&1
  [ -f "$work/linux/$t.wasm" ] || { echo "$t nolinuxbuild" >> "$work/linux.txt"; continue; }
  from=$(dirname "$(grep -rlE "qt_internal_add_test\($t( |\$)" "$src/tests/auto" --include=CMakeLists.txt | head -1)")
  rm -rf "${work:?}/run/$t"; mkdir -p "$work/run/$t/w"; cp -r "$from/." "$work/run/$t/w/"; cp "$work/linux/$t.wasm" "$work/run/$t/w/$t"
  (cd "$work/run/$t/w" && timeout 250 bash "$here/linux.sh" "$work/run/$t/o" "./$t" > /dev/null 2>&1)
  totals=$(grep -oE 'Totals: [0-9]+ passed, [0-9]+ failed' "$work/run/$t/o/output.txt" | grep -oE '[0-9]+' | tr '\n' ' ')
  echo "$t ${totals:-nototals}" >> "$work/linux.txt"
done
