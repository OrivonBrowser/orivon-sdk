#!/bin/bash
# closed.sh <out>: the probes of tests/probes/vulkan/draw run again on the tree as it is, lavapipe judging. Among them: a
# block bound with the size C gives it (blocks.*), one buffer read through one block and written through another in one
# dispatch (blocks.*, alias.*) and by two stages of one draw (twouse.*). <out> holds wasm/ and native/ from
# ../draw/build.sh.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(cd "${1:?}" && pwd); shift
[ $# != 0 ] || set -- state tex pass target alias odd members blocks twouse
L=$(cd "$here/../../../.." && pwd)
echo '[{"type":"expect","text":"ended with exit code","limit":280000}]' > "$out/steps.json"
list=; for p in "$@"; do
  VK_LOADER_DEBUG= timeout -k 5 300 "$out/native/$p" > "$out/$p.linux.txt" 2> "$out/$p.linux.err" || true
  list="$list${list:+,}{\"program\":\"$out/wasm/$p.wasm\",\"script\":\"$out/steps.json\",\"out\":\"$out/tab-$p\"}"
done
echo "[$list]" > "$out/many.json"; chmod -R a+rwX "$out"
bash "$here/../../run-one.sh" --many "$out/many.json" --timeout 300 > "$out/many.log" 2>&1 || true
for p in "$@"; do
  python3 "$L/tests/probes/vulkan/draw/judge.py" "$out/$p.linux.txt" "$out/tab-$p/output.txt" > "$out/$p.judge" || true
  echo "$p: $(grep -c '^ok ' "$out/$p.judge" || true) ok, $(grep -c '^not ok ' "$out/$p.judge" || true) not ok"
done
