#!/bin/bash
# clipboard.sh <out folder of tab.sh> <clip.wasm>: copy and paste between a Wayland program, an X program (xterm) and the
# page, in one tab. <out> is one tab.sh wrote (its files/ is used); clip.wasm is tests/run/clients/build.sh's. Ends with 0
# when every direction carried its text.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$here/../..
out=$1; cp "$2" "$out/files/bin/clip"
mapfile -t env < <(cd "$ui" && node --input-type=module -e "import { environment } from './serve/x11.js'; for (const [k, v] of Object.entries(environment)) console.log('--env\n' + k + '=' + v)")
node "$ui/tests/run/open.mjs" "${XSESSION:?the built xsession}" --files "$out/files" --out "$out/clipboard" --script "$here/steps/clipboard.json" --timeout 250 "${env[@]}" --env PATH=/bin:/usr/bin -- \
  /bin/sh -c '/orivon/app/bin/xterm -fn fixed -xrm "XTerm*selectToClipboard: true" & sleep 8; /orivon/app/bin/clip; wait' > /dev/null
python3 -I - "$out/clipboard" <<'END'
import json, sys
copied = json.load(open(sys.argv[1] + '/result.json'))['copied']
said = open(sys.argv[1] + '/output.txt').read()
want = [('Wayland to the page', copied[:1] == ['from-wayland']), ('X to the page', copied[1:2] == ['from']), ('X to Wayland', 'pasted from\n' in said)]
for name, ok in want:
    print(('ok   ' if ok else 'FAIL ') + name)
print('(see clipboard/inx.png for Wayland to X)')
sys.exit(0 if all(ok for _, ok in want) else 1)
END
