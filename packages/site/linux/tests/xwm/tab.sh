#!/bin/bash
# tab.sh <deps folder of the fork build> <out folder> [program [argument]...]: an X program in a real tab, through xsession,
# as a site serves it, and the same program on Xvfb; both pictures land in <out>. With no program: xeyes, xclock, xcalc,
# xlogo and xterm. Needs SHIM, BW_ROOT (the C library), CHROMIUM where playwright has none of its own, and xvfb, x11-apps.
# SCRIPT names a steps file of tests/run that takes the picture `first`. Fails when a program draws nothing in the tab or
# does not look as on Xvfb.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$here/../..
deps=$1; out=$(mkdir -p "$2" && cd "$2" && pwd); shift 2
runtime=$out/runtime
ORIVON_DEPS=${deps%/fork} bash "$ui/libs/x11-runtime.sh" "$runtime" > /dev/null
rm -rf "$out/files"; mkdir -p "$out/files/bin"; cp -r "$runtime" "$out/files/x11"
rc=0
# An X server takes seconds to start and the empty page is still all that time: the picture is taken after a while.
if [ -z "${SCRIPT:-}" ]; then SCRIPT=$out/steps.json; echo '[{"type":"sleep","ms":10000},{"type":"sleep","ms":10000},{"type":"shot","name":"first"}]' > "$SCRIPT"; fi
cp "$deps"/bin/{xeyes,xclock,xcalc,xlogo,xterm,x11perf} "$out/files/bin/" 2>/dev/null || true
mapfile -t env < <(cd "$ui" && node --input-type=module -e "import { environment } from './serve/x11.js'; for (const [k, v] of Object.entries(environment)) console.log('--env\n' + k + '=' + v)")
run () { # run <name> <program> [argument]...
  local name=$1 program=$2; shift 2
  rm -rf "$out/$name"; mkdir -p "$out/$name"
  node "$ui/tests/run/open.mjs" "$deps/bin/xsession" --files "$out/files" --out "$out/$name/tab" --timeout 240 --script "$SCRIPT" "${env[@]}" -- "/orivon/app/bin/$program" "$@" > "$out/$name/tab.out" 2> "$out/$name/tab.err" || { echo "$name: the tab's run failed: $(tail -1 "$out/$name/tab.err")"; rc=1; }
  local dir; dir=$(mktemp -d); [ "$(id -u)" != 0 ] || chown orv "$dir"
  cat > "$dir/run.sh" <<END
Xvfb :91 -screen 0 800x600x24 -nolisten tcp -fp built-ins > /dev/null 2>&1 & server=\$!
sleep 2
DISPLAY=:91 $program $* -geometry 800x600+0+0 -bw 0 > /dev/null 2>&1 & client=\$!
sleep 4
DISPLAY=:91 xwd -root -silent > screen.xwd
kill \$client \$server; wait
END
  bash "${BW_ROOT:?the C library}/libc/test.sh" --run "$dir" timeout -k 5 30 sh "$dir/run.sh" || true
  node "$here/xwd2png.mjs" "$dir/screen.xwd" "$out/$name/linux.png" || rc=1; rm -rf "$dir"
  node "$ui/tests/run/verdict.mjs" "$out/$name/tab" || rc=1
  echo "$name: $(node "$ui/tests/run/compare.mjs" "$out/$name/linux.png" "$out/$name/tab/first.png" --diff "$out/$name/diff.png" 2>&1 | tail -1)"
  node "$ui/tests/run/compare.mjs" "$out/$name/linux.png" "$out/$name/tab/first.png" > /dev/null 2>&1 || rc=1
}
if [ $# != 0 ]; then run "$(basename "$1")" "$@"; else for p in xeyes xclock xcalc xlogo; do run $p $p; done; run xterm xterm -fn fixed; fi
exit $rc
