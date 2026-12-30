#!/bin/bash
# keymaps.sh <deps folder of the fork build> <out folder>: the keymaps Xwayland compiles at its start, compiled ahead for
# libs/x11-runtime.sh (<deps>/../keymaps/). A run in a tab with no keymap ready saves what xkbcomp made (ORIVON_XKM_SAVE),
# and they are read out as text. A keymap is looked up by the hash of its source, so one that changes is compiled at run
# time again and nothing is wrong. Needs what tab.sh needs.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$here/../..
deps=$1; out=$(mkdir -p "$2" && cd "$2" && pwd)
ORIVON_KEYMAPS=none ORIVON_DEPS=${deps%/fork} bash "$ui/libs/x11-runtime.sh" "$out/runtime" > /dev/null
rm -rf "$out/files" "$out/runtime/xkm"; mkdir -p "$out/files/bin" "$out/runtime/xkm"; cp -r "$out/runtime" "$out/files/x11"; cp "$deps/bin/xeyes" "$out/files/bin/"
mapfile -t env < <(cd "$ui" && node --input-type=module -e "import { environment } from './serve/x11.js'; for (const [k, v] of Object.entries(environment)) console.log('--env\n' + k + '=' + v)")
printf '[{"type":"sleep","ms":10000},{"type":"sleep","ms":10000},{"type":"sleep","ms":10000},{"type":"sleep","ms":10000},{"type":"expect","text":"END-OF-KEYMAPS","limit":19000},{"type":"sleep","ms":500}]' > "$out/steps.json"
node "$ui/tests/run/open.mjs" "$deps/bin/xsession" --files "$out/files" --out "$out/run" --script "$out/steps.json" --timeout 250 "${env[@]}" --env PATH=/bin:/usr/bin --env ORIVON_XKM_SAVE=/tmp/saved -- \
  /bin/sh -c 'mkdir -p /tmp/saved; /orivon/app/bin/xeyes & sleep 40; cd /tmp/saved; for f in *.xkm; do echo "KEYMAP $f $(base64 -w 0 $f)"; done; echo END-OF-KEYMAPS; kill %1' > /dev/null 2>&1 || true
to=${deps%/fork}/keymaps; mkdir -p "$to"
grep '^KEYMAP ' "$out/run/output.txt" | while read -r _ name data; do
  case $name in *[!0-9a-f]*.xkm | .*) continue ;; esac
  printf '%s' "$data" | base64 -d > "$to/$name"
done
ls -l "$to"
