#!/bin/bash
# run.sh <folder>: builds the probes here and runs them in Orivon, one line a check. Needs the kit's variables of
# `orivon-sdk linux env` (ORIVON_BUILD=fork), sets built from this tree (gl with libGL, gtk3, gtk4), ORIVON and SDK.
# GLAD names the folder `glad --generator=c --api=gl=2.1` wrote; without it the glad probe is left out.
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd)
: "${ORIVON_KIT:?}" "${SDK:?}"
export PKG_CONFIG="orivon-pkg-config --static"
flags () { orivon-pkg-config --static --cflags --libs "$@"; }
build () { local name=$1; shift; orivon-cc -O1 -w "$@" -o "$out/$name.wasm"; }
build self "$here/dlopen-self.c" $(flags egl gmodule-export-2.0)
build builder3 "$here/builder.c" $(flags gtk+-3.0 gmodule-export-2.0)
build builder4 "$here/builder.c" $(flags gtk4 gmodule-export-2.0) -Wl,--allow-multiple-definition
build device "$here/egl-device.c" $(flags egl)
probes="self builder3 builder4 device"
[ -z "${GLAD:-}" ] || { build glad -I"$GLAD/include" "$here/glad-own.c" "$GLAD/src/glad.c" $(flags gl egl); probes="$probes glad"; }
SDK=$SDK sh "$here/../../cli/gtk3-own-protocol.sh" "$out/own-protocol.wasm"; probes="$probes own-protocol"
chmod -R a+rwX "$out"
echo '[{"type":"ended","limit":19000}]' > "$out/end.json"
for p in $probes; do
  bash "$here/../../run-one.sh" "$out/$p.wasm" --script "$out/end.json" --timeout 120 --size 500x400 --out "$out/$p" > "$out/$p.log" 2>&1 || true
  echo "$p: $(grep -c '^ok' "$out/$p/output.txt") ok, $(grep -c '^not ok' "$out/$p/output.txt") not ok"
  grep '^not ok' "$out/$p/output.txt" || true
done
