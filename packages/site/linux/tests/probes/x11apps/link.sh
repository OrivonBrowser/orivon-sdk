#!/bin/sh
# link.sh <out>: every .pc file of the x11 set links a program that takes the address of every function of its library.
# One line a check: `ok <claim>` or `not ok <claim> <what was seen>`. Needs ORIVON_LINUX_CACHE and ORIVON_BUILD=fork.
set -u
export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
out=${1:?an output folder}; mkdir -p "$out"; cd "$out" || exit 1
eval "$(node "$sdk" linux env)"
P=$ORIVON_PREFIX; NM=$ORIVON_KIT/toolchain/llvm/bin/llvm-nm
# <pc module> <archive holding its functions>
for pair in $(cat "$here/modules.txt"); do
  pc=${pair%:*}; lib=${pair#*:}
  flags=$(node "$sdk" linux pkg-config --cflags --libs "$pc" 2> "$pc.err") || { echo "not ok pc-$pc pkg-config: $(head -1 "$pc.err")"; continue; }
  "$NM" --defined-only "$P/lib/$lib.a" 2> /dev/null | awk '($2=="T"||$2=="W") && $3!~/^_/ && $3!~/[.$]/ && $3!="main" && $3!~/(ClassRec|WidgetClass|ClassRecord)$/{print $3}' | sort -u > "$pc.syms"
  [ -s "$pc.syms" ] || { echo "not ok pc-$pc no functions in $lib.a"; continue; }
  { awk '{print "extern char " $1 "[] __asm__(\"" $1 "\");"}' "$pc.syms" > /dev/null
    awk '{print "extern void " $1 "(void);"}' "$pc.syms"; echo 'void (*volatile all[])(void) = {'; sed 's/$/,/' "$pc.syms"; echo '0};'; echo 'int main(void) { return all[0] == 0; }'; } > "$pc.c"
  if orivon-cc -w -fno-builtin "$pc.c" $flags -o "$pc.wasm" > "$pc.log" 2>&1; then echo "ok pc-$pc ($(wc -l < "$pc.syms") functions)"
  else echo "not ok pc-$pc $(grep -E 'undefined|error' "$pc.log" | head -3 | tr '\n' ' ' | cut -c1-300)"; fi
done
