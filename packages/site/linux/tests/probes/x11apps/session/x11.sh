#!/bin/sh
# x11.sh <out> <built> <linux|orivon>: the programs of x11-apps and x11-utils used with keys and pointer, one browser for all.
# <built>/<name>.wasm is made by ../build-apps.sh, <built>/f-<name>/ holds its app-defaults (xedit also its lisp folder, with
# `make LISPDIR=/orivon/app/lisp`, and doc.txt). Linux runs the system's /usr/bin programs under Xvfb.
set -u
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?out} built=$(cd "${2:?built}" && pwd) side=${3:?linux or orivon}; mkdir -p "$out"; out=$(cd "$out" && pwd)
python3 - "$out" "$built" <<'PY'
import json, sys
out, built = sys.argv[1:]
W = lambda ms=900: {"type": "sleep", "ms": ms}
S = lambda n: {"type": "shot", "name": n}
M = lambda x, y: {"type": "move", "x": x, "y": y}
T = lambda t: {"type": "type", "text": t}
D, U = {"type": "down"}, {"type": "up"}
C = lambda x, y: {"type": "click", "x": x, "y": y}
start = [W(2500), S("start")]
ses = {
    'xedit': start + [C(400, 300), T("Ünï "), W(), S("typed")],
    'bitmap': start + [C(300, 200), M(300, 300), D, M(450, 330), U, W(), S("drawn")],
    'viewres': start + [M(20, 20), D, W(1000), S("menu"), U],
    'editres': start + [M(20, 12), D, W(1000), S("menu"), U],
    'xfd': start + [C(60, 120), W(), S("clicked")],
    'xcalc': [W(3000), M(100, 100), T("7*6="), W(), S("calc")],
    'ico': [W(2500), S("a"), W(1500), S("b")],
}
args = {'xedit': ['doc.txt'], 'xfd': ['-fn', 'fixed']}
runs = []
for name, steps in ses.items():
    json.dump(steps, open(f'{out}/{name}.json', 'w'))
    runs.append({"program": f"{built}/{name}.wasm", "args": args.get(name, []), "files": f"{built}/f-{name}",
                 "env": {"XAPPLRESDIR": "."}, "script": f"{out}/{name}.json", "size": "800x600", "out": f"{out}/{name}"})
json.dump(runs, open(f'{out}/many.json', 'w'))
open(f'{out}/list', 'w').write(''.join(f"{n} {' '.join(args.get(n, []))}\n" for n in ses))
PY
if [ "$side" = linux ]; then
  while read -r name args; do
    # shellcheck disable=SC2086
    (cd "$built/f-$name" && timeout -k 5 60 python3 "$here/xjudge.py" "$out/$name.json" "$out/$name" "/usr/bin/$name" $args < /dev/null) > "$out/$name.log" 2>&1
    echo "ran $name $?"
  done < "$out/list"
else
  OTIME=600 bash "$here/../../run-one.sh" --many "$out/many.json" > "$out/many.log" 2>&1; echo "ran all $?"
fi
