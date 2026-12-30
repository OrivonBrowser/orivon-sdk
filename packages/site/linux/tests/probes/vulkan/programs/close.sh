#!/bin/bash
# close.sh: a tab that was resized and hidden closes. vkcube (after vkcube.sh) through both, in Orivon. The person's way,
# Ctrl+W, is the judge: the runner's own `close` step clicks the close button of a tab that is not in front.
. "$(dirname "$0")/lib.sh"
t=$O/close; mkdir -p "$t"
cat > "$t/steps.json" <<'J'
[{"type":"sleep","ms":5000},{"type":"resize","width":500,"height":700},{"type":"sleep","ms":2000},{"type":"resize","width":800,"height":600},
 {"type":"hide"},{"type":"sleep","ms":4000},{"type":"resize","width":640,"height":480},{"type":"show"},{"type":"sleep","ms":3000},
 {"type":"shot","name":"b"},{"type":"close"}]
J
chmod -R a+rwX "$t"
bash "$here/../../run-one.sh" "$O/wasm/vkcube.wasm" --script "$t/steps.json" --size 800x600 --out "$t/out" > "$t/log" 2>&1
python3 -c 'import json,sys; r=json.load(open(sys.argv[1])); print("ok vkcube.close" if r["error"] is None else "not ok vkcube.close "+r["error"])' "$t/out/result.json"
