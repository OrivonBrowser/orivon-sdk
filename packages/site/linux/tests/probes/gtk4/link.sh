#!/bin/bash
# link.sh <out.wasm> <objects...>   (extra flags in EXTRA)
eval "$(ORIVON_BUILD=fork node $SDK linux env)"
out=$1; shift
orivon-cc "$@" -o $out $(orivon-pkg-config --static --libs gtk4 gtk4-unix-print) ${EXTRA:-} 2>&1 | grep -E 'error|undefined|duplicate' | head -20
ls -la $out
