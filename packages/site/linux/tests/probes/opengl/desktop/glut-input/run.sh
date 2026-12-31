#!/bin/bash
# run.sh <out>: glut-rest.c on this computer (freeglut 3.8 under Xvfb, FREEGLUT its prefix, keys by xdotool) and in Orivon
# (set libgl, eh), the same keys and presses (GLUT_LIB, a changed libglut.a, stands before the set's); judged line by line by ../judge.mjs.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd)
gcc -O1 -DGLUT_HAS_SWAP "$here/glut-rest.c" -I"$FREEGLUT/include" -o "$out/linux" -L"$FREEGLUT/lib" -lglut -lGL -lm -Wl,-rpath,"$FREEGLUT/lib"
(eval "$(ORIVON_BUILD=eh node "${SDK:?}" linux env)"; orivon-cc -O1 -DGLUT_HAS_SWAP "$here/glut-rest.c" ${GLUT_LIB:-} $(orivon-pkg-config --static --cflags --libs glut glu gl) -lm -lunwind -o "$out/glut-rest.wasm")
cat > "$out/drive.sh" <<'D'
"$1/linux" > "$1/linux.txt" & p=$!
for i in $(seq 50); do grep -q ready "$1/linux.txt" && break; sleep 0.2; done; sleep 1
w=$(xdotool search --name '^one$' | tail -1); xdotool windowfocus "$w" || true; xdotool mousemove --window "$w" 200 150; sleep 0.5
xdotool key a; xdotool key shift+b; xdotool key ctrl+c; xdotool key alt+d; xdotool key ctrl+shift+Left; xdotool key F5; sleep 0.5
xdotool click 1; xdotool keydown ctrl click 3 keyup ctrl; sleep 0.5
xdotool click 4 click 5; xdotool key w; xdotool click 4 click 5; sleep 0.5
xdotool keydown h; sleep 1.5; xdotool keyup h key e key i keydown h; sleep 1.5; xdotool keyup h key e
xdotool key 1; sleep 4; xdotool key 0; sleep 3; xdotool key q; wait $p
D
timeout 60 xvfb-run -a bash "$out/drive.sh" "$out"
cat > "$out/steps.json" <<'S'
[{"type":"expect","text":"ready","limit":90000},{"type":"sleep","ms":1500},{"type":"move","x":200,"y":150},{"type":"sleep","ms":500},
{"type":"key","key":"a"},{"type":"key","key":"Shift+B"},{"type":"key","key":"Control+c"},{"type":"key","key":"Alt+d"},{"type":"key","key":"Control+Shift+ArrowLeft"},{"type":"key","key":"F5"},{"type":"sleep","ms":500},
{"type":"click","x":200,"y":150},{"type":"keydown","key":"Control"},{"type":"click","x":200,"y":150,"button":3},{"type":"keyup","key":"Control"},{"type":"sleep","ms":500},
{"type":"wheel","x":200,"y":150,"dy":-1},{"type":"wheel","x":200,"y":150,"dy":1},{"type":"key","key":"w"},{"type":"wheel","x":200,"y":150,"dy":-1},{"type":"wheel","x":200,"y":150,"dy":1},{"type":"sleep","ms":500},
{"type":"keydown","key":"h"},{"type":"sleep","ms":1500},{"type":"keyup","key":"h"},{"type":"key","key":"e"},{"type":"key","key":"i"},{"type":"keydown","key":"h"},{"type":"sleep","ms":1500},{"type":"keyup","key":"h"},{"type":"key","key":"e"},
{"type":"key","key":"1"},{"type":"expect","text":"at interval 1","limit":30000},{"type":"key","key":"0"},{"type":"expect","text":"at interval 0","limit":30000},{"type":"shot","name":"after"},{"type":"key","key":"q"},{"type":"expect","text":"done","limit":10000}]
S
chmod -R a+rwX "$out"
bash "$here/../../../run-one.sh" "$out/glut-rest.wasm" --script "$out/steps.json" --size 400x300 --out "$out/tab" > "$out/tab.log" 2>&1 || true
node "$here/../judge.mjs" "$out/linux.txt" "$out/tab/output.txt" glut-rest
