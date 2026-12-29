#!/bin/sh
# build-motif-demos.sh <out> <motif source> [linux]: each folder of demos/programs is compiled with its .c files against
# libXm, as a developer's Makefile would; `linux` uses this computer's compiler and Motif, the judge.
set -u
export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=${1:?out}; src=${2:?source}; mkdir -p "$out"; CC=cc; EXTRA=
[ "${3:-}" = linux ] || { eval "$(node "$sdk" linux env)"; CC=orivon-cc; }
for dir in "$src"/demos/programs/*/; do
  n=$(basename "$dir"); [ "$n" != pixmaps ] || continue
  # A folder may hold several programs: each file with a main() is one, the others are shared by all.
  mains=$(grep -lE '^((int|void|static int)[[:space:]]+)?main[[:space:]]*\(|^main\b' "$dir"*.c 2> /dev/null); rest=
  for f in "$dir"*.c; do case " $(echo $mains) " in *" $f "*) ;; *) rest="$rest $f" ;; esac; done
  [ -n "$mains" ] || { echo "not ok demo-$n no main found"; continue; }
  for m in $mains; do
    p=$(basename "$m" .c)
    # shellcheck disable=SC2086
    # libMrm, the reader of compiled UIL, only where the demo asks for it.
    exm=$(ls "$src"/demos/lib/Exm/*.c | grep -v ExmMrm); mrm=
    if grep -q Mrm "$dir"*.c; then exm=$(ls "$src"/demos/lib/Exm/*.c); mrm=-lMrm; fi
    wsm=; ! grep -q "Wsm/" "$dir"*.c || wsm=$(ls "$src"/demos/lib/Wsm/*.c | grep -vE "/(recv|send)\.c")
    if $CC -w -std=gnu89 -Wno-int-conversion -Wno-incompatible-function-pointer-types -DHAVE_CONFIG_H -I"$dir" -I"$src/demos/lib" -I"$src/include" -I"$out/inc" -I"$src" -I"$src/demos/programs" -idirafter "$src/lib" "$m" $rest $(ls "$src"/demos/lib/Xmd/*.c | grep -v onHelp) $exm $wsm -o "$out/$n-$p.wasm" $mrm -lXm -lXt -lXmu -lXext -lX11 -lm > "$out/$n-$p.log" 2>&1; then echo "ok demo-$n-$p"
    else echo "not ok demo-$n-$p $(grep -E 'error|undefined' "$out/$n-$p.log" | head -2 | sed 's/.*error: //' | tr '\n' ' ' | cut -c1-200)"; fi
  done
done
