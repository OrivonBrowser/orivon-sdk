#!/bin/bash
# run.sh <work folder>: the probes on this machine (lavapipe judges) and in Orivon. NAGA names a built translator for
# translate.mjs; SDK names orivon-sdk.js and ORIVON_LINUX_CACHE a cache
# holding that translator; tabs are opened by ../../run-one.sh.
# VKLIB names a built libvulkan.a.
set -eu
here=$(cd "$(dirname "$0")" && pwd); w=$(mkdir -p "$1" && cd "$1" && pwd)
node "$here/translate.mjs" "${NAGA:?}" "$w/translate" || true
for f in ring.comp full.vert count.frag; do
  glslangValidator -V --target-env vulkan1.1 --vn "${f%.*}_spv" "$here/$f" -o "$w/$f.h" > /dev/null
done
gcc -O1 -I"$here/../api" -I"$w" "$here/lost.c" -lvulkan -o "$w/lost"
gcc -O1 "$here/../shaders/runner.c" -lvulkan -o "$w/runner"
mkdir -p "$w/cases"
names=; : > "$w/cases/cases.txt"
for n in inner_loop inner_switch default_shared into_default_last atomic_load integer_texture; do
  glslangValidator -V --target-env vulkan1.1 "$here/shaders/$n.comp" -o "$w/cases/$n.spv" > /dev/null
  echo "comp $n $n.spv" >> "$w/cases/cases.txt"
done
(
  eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"
  libs="${VKLIB:-} $("$ORIVON_KIT/bin/orivon-pkg-config" --cflags --libs vulkan)"
  "$ORIVON_KIT/bin/orivon-cc" -O1 "$here/../shaders/runner.c" $libs -o "$w/runner.wasm"
  "$ORIVON_KIT/bin/orivon-cc" -O1 -I"$here/../api" -I"$w" "$here/lost.c" $libs -o "$w/lost.wasm"
)
"$w/lost" > "$w/lost-linux.txt" || true
(cd "$w/cases" && timeout -k 5 100 "$w/runner" cases.txt 2> "$w/native.txt")
chmod -R a+rwX "$w"
OTIME=200 bash "$here/../../run-one.sh" "$w/lost.wasm" --out "$w/lost-tab" --timeout 120 > "$w/lost-tab.log" 2>&1 || true
OTIME=200 bash "$here/../../run-one.sh" "$w/runner.wasm" /orivon/app/cases.txt --files "$w/cases" --out "$w/tab" --timeout 120 > "$w/tab.log" 2>&1 || true
echo "== Linux"; cat "$w/lost-linux.txt"
echo "== Orivon"; grep -E "^(not )?ok|^end|orivon vulkan" "$w/lost-tab/output.txt" || tail -20 "$w/lost-tab.log"
python3 - "$w" <<'PY'
import re, sys
def cases(path):
    return {n.partition(':')[0]: n.partition(':')[2].split('runner done')[0].split('orivon vulkan:')[0].split()
            for n in re.split(r'(?m)^case ', open(path).read())[1:]}
w = sys.argv[1]
want, got = cases(f'{w}/native.txt'), cases(f'{w}/tab/output.txt')
for name in want:
    print(f'ok {name}' if want[name] == got.get(name) else f'not ok {name} linux {want[name][:8]} orivon {(got.get(name) or ["nothing"])[:8]}')
PY
