#!/bin/bash
# run.sh <out> [PIGLIT=<folder>]: Piglit's GLSL 1.10 and 1.20 tests (Ubuntu's package piglit, unpacked: PIGLIT names its folder with
# tests/ and generated_tests/) on this computer's Mesa and on the set libgl in Orivon, in PARTS runs (default 8) of one browser. One line for each
# test Mesa passes and the tab does not, and the counts.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1/files" && cd "$1" && pwd); parts=${PARTS:-8}
python3 -I "$here/bundle.py" "${PIGLIT:?}" "$out/files/tests.txt"
gcc -O1 -w "$here/runner.c" -o "$out/linux" -lEGL -lGL -lm
(eval "$(ORIVON_BUILD=eh node "${SDK:?}" linux env)"; orivon-cc -O1 -w "$here/runner.c" ${LIBGL_PREFIX:+-L"$LIBGL_PREFIX/lib"} $(orivon-pkg-config --static --cflags --libs gl) -lm -o "$out/runner.wasm") || exit 1
# A test that takes Mesa down (one asks llvmpipe for more memory than there is) is left behind, and the rest goes on after it.
if [ ! -s "$out/linux.txt" ]; then
  first=0
  for _ in $(seq 20); do
    (ulimit -v 3000000; EGL_PLATFORM=surfaceless LIBGL_ALWAYS_SOFTWARE=1 LP_NUM_THREADS=2 timeout 600 "$out/linux" "$out/files/tests.txt" 0 1 $first) >> "$out/linux.txt" 2> "$out/linux.err" && break
    first=$(grep '^at ' "$out/linux.err" | tail -1 | cut -d' ' -f2); echo "# Mesa ends at $(grep '^at ' "$out/linux.err" | tail -1)"
  done
fi
echo '[{"type":"expect","text":"\ndone","limit":600000}]' > "$out/steps.json"
node -e 'const [out, parts] = process.argv.slice(1); const list = []; for (let i = 0; i < parts; i++) list.push({ program: `${out}/runner.wasm`, args: ["/orivon/app/tests.txt", String(i), parts], files: `${out}/files`, script: `${out}/steps.json`, size: "640x480", timeout: 700, out: `${out}/tab${i}` }); require("fs").writeFileSync(`${out}/many.json`, JSON.stringify(list))' "$out" "$parts"
chmod -R a+rwX "$out"
OTIME=${OTIME:-6000} bash "$here/../../../run-one.sh" --many "$out/many.json" > "$out/run.log" 2>&1
cat "$out"/tab*/output.txt | grep '^TEST' > "$out/tab.txt"
python3 -I - "$out/linux.txt" "$out/tab.txt" <<'P'
import sys, collections
def read(path): return {l.split(" ", 3)[1]: l.rstrip("\n").split(" ", 3)[2:] for l in open(path, errors="replace") if l.startswith("TEST ")}
linux, tab = map(read, sys.argv[1:3]); c = collections.Counter()
for name, r in linux.items():
    t = tab.get(name, ["missing"]); c[f"linux {r[0]}, tab {t[0]}"] += 1
    if r[0] == "pass" and t[0] != "pass": print("not ok", name, " ".join(t)[:260])
print("#", dict(c))
P
