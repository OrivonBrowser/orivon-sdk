#!/bin/sh
# mismatches.sh <out>: each X11 library linked whole with the others it stands on. A call whose arguments or result differ
# from the definition is a trap in WebAssembly where Linux runs it: none may be left.
set -u
out=${1:?out}; mkdir -p "$out"; export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); eval "$(node "$here/../../../../../sdk/bin/orivon-sdk.js" linux env)"
echo 'int main(void) { return 0; }' > "$out/e.c"
for file in "$ORIVON_PREFIX"/lib/libX*.a "$ORIVON_PREFIX"/lib/libICE.a "$ORIVON_PREFIX"/lib/libSM.a "$ORIVON_PREFIX"/lib/libxcb*.a "$ORIVON_PREFIX"/lib/libMrm.a; do
  [ -f "$file" ] && [ ! -h "$file" ] || continue
  name=$(basename "$file" .a)
  timeout -k 5 120 orivon-cc "$out/e.c" -o "$out/e.wasm" -Wl,--allow-multiple-definition,--allow-undefined -Wl,--whole-archive "-l${name#lib}" -Wl,--no-whole-archive \
    -lXaw7 -lXm -lXt -lXmu -lXext -lX11 -lm -lfontconfig -lfreetype -lexpat -lz > "$out/$name.log" 2>&1
  if [ $? -ne 0 ]; then echo "not ok types-$name does not link: $(grep -m1 error "$out/$name.log" | cut -c1-200)"
  elif grep -q 'signature mismatch' "$out/$name.log"; then echo "not ok types-$name $(grep 'signature mismatch' "$out/$name.log" | sed 's/.*mismatch: //' | tr '\n' ' ')"
  else echo "ok types-$name"; fi
done
