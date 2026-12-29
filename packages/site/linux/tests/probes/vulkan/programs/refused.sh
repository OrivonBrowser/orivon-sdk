#!/bin/bash
# refused.sh: refused.c run by the program host under Node; the extension it lacks must be named on the error stream.
. "$(dirname "$0")/lib.sh"
kit fork
orivon-cc "$here/refused.c" $(orivon-pkg-config --static --libs vulkan) -o "$O/wasm/refused.wasm"
out=$(timeout -k 5 60 "$L/../../../node_modules/.bin/wasix-run" "$O/wasm/refused.wasm" 2>&1)
echo "$out" | grep -E '^(not )?ok'
echo "$out" | grep -q 'not offered: VK_KHR_not_a_real_extension' && echo "ok refused.instance-extension-named" || echo "not ok refused.instance-extension-named"
