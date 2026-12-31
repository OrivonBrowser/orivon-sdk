#!/bin/bash
# run.sh <gl4es source>: convert.c with that source's converter (libs/gl4es.sh leaves it patched), on this computer under the
# address and undefined behaviour sanitizers. One line a case.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=${1:?the folder of gl4es}; out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
gcc -D_GNU_SOURCE -g -w -fsanitize=address,undefined -I"$src/src/gl" -I"$src/include" "$here/convert.c" "$src"/src/gl/arb*.c -lm -o "$out/convert" || exit 1
for i in $(seq 0 19); do
  if ASAN_OPTIONS=detect_leaks=0 timeout -k 5 20 "$out/convert" "$i" > "$out/log" 2>&1 && ! grep -q "runtime error" "$out/log"; then echo "ok $i $(head -1 "$out/log")"
  else echo "not ok $i $(grep -m1 -o 'ERROR: Addr.*\|runtime error.*' "$out/log" | cut -c1-90)"; fi
done
