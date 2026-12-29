#!/bin/bash
# all.sh <out folder> [judge...]: runs every judge of this repository, of the program host and of the C library, and names each
# with its verdict: PASS, FAIL, or NOT RUN with what it lacks. Ends with 0 only when every judge asked for ran and passed; with no
# name, that is all of them. `all.sh --list` names them. Each judge's output is <out>/<name>.log.
# Needs the C library's env sourced (W, BW_ROOT), SHIM a checkout of orivon-shim, and Chromium (CHROMIUM). What a judge is run on
# is named by the variable it asks for below: a built program, a folder of built tests.
set -u
UI=$(cd "$(dirname "$0")/.." && pwd); export UI
# The counts that passed when last kept: fewer is a failure, so that a test which stopped running is seen.
export UI_UNITS=${UI_UNITS:-313} HEADFUL_UNITS=${HEADFUL_UNITS:-6} SHIM_UNITS=${SHIM_UNITS:-24205} CLIB_TESTS=${CLIB_TESTS:-442}
export ESBUILD=${ESBUILD:-$UI/node_modules/.bin/esbuild}

# vitest_kept <count> <folder> [vitest argument]...: vitest passes and at least <count> tests passed.
vitest_kept () {
  local kept=$1 report; report=$(mktemp); cd "$2" || return 1; shift 2
  ${VITEST_UNDER:-} npx vitest run --reporter=default --reporter=json --outputFile="$report" "$@" || { rm -f "$report"; return 1; }
  node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); const n = r.numPassedTests; const kept = Number(process.argv[2])
    console.log(`${n} tests passed, ${r.numFailedTests} failed, ${r.numPendingTests} skipped; ${kept} are kept`); process.exit(n >= kept && r.numFailedTests === 0 ? 0 : 1)' "$report" "$kept"
  local status=$?; rm -f "$report"; return $status
}
clib_tests () {
  local log; log=$(mktemp)
  (cd "$W/b" && bash libc/test.sh) 2>&1 | tee "$log"; local status=${PIPESTATUS[0]} passed
  passed=$(sed -n 's/^RESULT [A-Z]*: \([0-9]*\) passed.*/\1/p' "$log"); rm -f "$log"
  [ "$status" = 0 ] && [ "${passed:-0}" -ge "$CLIB_TESTS" ] || { echo "FAIL: ${passed:-0} passed, $CLIB_TESTS are kept"; return 1; }
}
# A part that says SKIP has not run, whatever the script ends with.
clib_host () {
  local log; log=$(mktemp)
  (cd "$W/b" && bash libc/tests/run.sh) 2>&1 | tee "$log"; local status=${PIPESTATUS[0]}
  ! grep -q '^SKIP' "$log" || status=1; rm -f "$log"; return "$status"
}
# in_sandbox <folder> <script of tests/sdl> <argument>...: the script and its verdicts, run where native programs run.
in_sandbox () {
  local dir=$1 script=$2; shift 2
  mkdir -p "$dir"; cp "$UI/tests/sdl/verdict.sh" "$UI/tests/sdl/$script" "$dir/"; [ "$(id -u)" != 0 ] || chown -R orv "$dir"
  bash "$W/b/libc/test.sh" --run "$dir" bash "./$script" "$@"
}
gtk_tab () { sh "$UI/tests/gtk/tab.sh" "$1" "$GTK_PREFIX" "$2"; }
export -f vitest_kept clib_tests clib_host in_sandbox gtk_tab

# judge <name> <seconds> <needs> <command>: needs are words, var:NAME (set), cmd:name (found), path:/a (there), pkg:name (known
# to pkg-config).
NAMES=() NEEDS=() LIMITS=() COMMANDS=()
judge () { NAMES+=("$1"); LIMITS+=("$2"); NEEDS+=("$3"); COMMANDS+=("$4"); }

judge ui-types 600 'path:$UI/node_modules' 'cd "$UI" && npm run typecheck'
judge ui-units 1200 'var:CHROMIUM' 'vitest_kept $UI_UNITS "$UI"'
judge ui-headful 900 'cmd:xvfb-run cmd:xdotool cmd:setxkbmap' 'HEADFUL=1 VITEST_UNDER="xvfb-run -a" vitest_kept $HEADFUL_UNITS "$UI" tests/page/headful.test.ts'
judge wire 900 'var:SHIM cmd:weston' 'CLIB="$W/b" OUT="$OUT/wire.d" bash "$UI/tests/wire/run.sh"'
judge dbus-bus 900 'path:/usr/lib/dbus-1.0/installed-tests/dbus/test-dbus-daemon' 'bash "$UI/tests/session/dbus-tests.sh" bus'
judge dbus-daemon 900 'path:/usr/lib/dbus-1.0/installed-tests/dbus/test-dbus-daemon cmd:dbus-daemon' 'bash "$UI/tests/session/dbus-tests.sh" daemon'
judge portal 300 'cmd:weston cmd:pkg-config pkg:gtk+-3.0' 'bash "$UI/tests/session/portal-gtk.sh"'
judge bus-host 600 'var:SHIM var:BUS_PROGRAMS' 'bash "$UI/tests/session/host.sh" "$BUS_PROGRAMS"'
judge sound-linux 900 'cmd:pulseaudio cmd:pactl' 'node "$UI/tests/sound/judge.ts" linux && node "$UI/tests/sound/programs.ts" linux'
judge sound-host 900 'var:SOUND_BUILD var:DEPS' 'node "$UI/tests/sound/judge.ts" host "$SOUND_BUILD" && node "$UI/tests/sound/programs.ts" host "$DEPS"'
judge versions 600 'var:SHIM' 'node "$UI/tests/versions/run.mjs" "$OUT/versions.d"'
judge gl 900 'var:DEPS var:C_LIBRARY path:$DEPS/lib/libEGL.a' 'OUT= bash "$UI/tests/gl/run.sh"'
judge gl-tab 600 'var:CHROMIUM' 'cd "$UI" && node tests/gl/tab-cases.mjs'
# The browser's own OpenGL, on this computer's driver (llvmpipe where there is no card): a card counts some things otherwise than SwiftShader does.
judge gl-tab-card 600 'var:CHROMIUM' 'cd "$UI" && ANGLE=gl-egl node tests/gl/tab-cases.mjs'
judge gl-native 600 'var:C_LIBRARY cmd:wayland-scanner' 'bash "$UI/tests/gl/native.sh"'
judge vk 900 'var:VK_BUILD var:CHROMIUM' 'node "$UI/tests/vk/run.mjs" "$VK_BUILD"'
judge xwm 600 'var:BW_ROOT cmd:Xwayland' 'WORK= bash "$UI/tests/xwm/run.sh"'
judge x-programs 1800 'var:SHIM var:X11_DEPS path:$X11_DEPS/bin/xsession cmd:Xvfb' 'bash "$UI/tests/xwm/tab.sh" "$X11_DEPS" "$OUT/x-programs.d"'
judge x11perf 2400 'var:SHIM var:X11_DEPS path:$X11_DEPS/bin/x11perf cmd:x11perf path:$OUT/x-programs.d/files' 'XSESSION="$X11_DEPS/bin/xsession" bash "$UI/tests/xwm/x11perf.sh" "$OUT/x-programs.d" "$OUT/x11perf.d"'
judge foot 600 'var:SHIM var:FOOT cmd:foot cmd:weston' 'ORIVON_B="$W/b" bash "$UI/tests/run/foot.sh" "$OUT/foot.d"'
judge matrix 3600 'var:SHIM var:MATRIX_PROGRAMS cmd:weston' 'ORIVON_B="$W/b" node "$UI/tests/run/matrix.mjs" --programs "$MATRIX_PROGRAMS" --out "$OUT/matrix.d"'
judge gtk3-tab 600 'var:SHIM var:GTK_PREFIX var:GTK3_FACTORY' 'gtk_tab "$GTK3_FACTORY" "$OUT/gtk3-tab.d"'
judge gtk4-tab 600 'var:SHIM var:GTK_PREFIX var:GTK4_FACTORY' 'gtk_tab "$GTK4_FACTORY" "$OUT/gtk4-tab.d"'
judge gtk3-suite 3600 'var:GTK_SUITES' 'bash "$UI/libs/gtk3.sh" test-linux'
judge gtk4-suite 5400 'var:GTK_SUITES' 'bash "$UI/libs/gtk4.sh" test-linux'
judge sdl-audio 900 'var:SHIM cmd:pulseaudio path:$W/build/sdl/fork/sdl2-wasm/build/test/loopwave' 'bash "$UI/tests/sdl/audio.sh"'
judge sdl-decode 900 'var:SHIM cmd:ffmpeg path:$W/deps/sdl-linux/lib/libSDL2_image.a' 'bash "$UI/tests/sdl/decode.sh"'
judge sdl-windows 600 'var:SDL_TESTS cmd:weston' 'in_sandbox "$OUT/sdl-windows.d" linux-window.sh "$OUT/sdl-windows.d/out" "$SDL_TESTS"'
judge doom 900 'var:DOOM var:DOOM_WAD cmd:weston' 'in_sandbox "$OUT/doom.d" doom.sh "$OUT/doom.d/out" "$DOOM" "$DOOM_WAD"'
judge scumm 600 'var:SCUMMVM var:SCUMM_DATA cmd:weston' 'in_sandbox "$OUT/scumm.d" scumm.sh "$OUT/scumm.d/out" "$SCUMMVM" "$SCUMM_DATA" "${SCUMM_GAME:-sky}"'
judge qt 3600 'var:QT_PICTURES' 'for s in pictures-linux pictures-host wayland-linux wayland-host; do bash "$UI/tests/qt/programs.sh" $s || exit 1; done'
judge e2e 3600 'var:ORIVON_CHECKOUT var:ORIVON_UI_SITES cmd:xvfb-run' 'xvfb-run -a node "$UI/tests/orivon/run.mjs" "$ORIVON_CHECKOUT"'
judge gl-desktop 600 'var:C_LIBRARY var:DEPS var:GL4ES' 'OUT= bash "$UI/tests/gl/desktop.sh"'
judge vk-native 600 'var:C_LIBRARY var:W' 'bash "$UI/tests/vk/native.sh"'
judge shim-types 600 'var:SHIM path:$SHIM/node_modules' 'cd "$SHIM" && npm run typecheck && for c in natives page-globals links contracts-copy support electron-exports root-certificates; do npm run check:$c || exit 1; done'
judge shim-units 5400 'var:SHIM path:$SHIM/node_modules' 'vitest_kept $SHIM_UNITS "$SHIM"'
judge clib-host 900 'var:SHIM var:BW_ROOT' 'clib_host'
judge clib-areas 3600 'var:SHIM var:BW_ROOT' 'clib_tests'

[ "${1:-}" != --list ] || { printf '%s\n' "${NAMES[@]}"; exit 0; }
OUT=$(mkdir -p "${1:?all.sh <out folder> [judge...]}" && cd "$1" && pwd); export OUT; shift
chmod 755 "$OUT"; : > "$OUT/verdicts.txt"
for asked; do case " ${NAMES[*]} " in *" $asked "*) ;; *) echo "no judge $asked (all.sh --list)" >&2; exit 64 ;; esac; done

lacks () { # lacks <needs>: the first that is not there.
  local need what
  for need in $1; do
    eval "what=${need#*:}"
    case $need in
      var:*) [ -n "${!what:-}" ] || { echo "$what is not set"; return 0; } ;;
      cmd:*) command -v "$what" > /dev/null || { echo "no $what"; return 0; } ;;
      path:*) [ -e "$what" ] || { echo "no $what"; return 0; } ;;
      pkg:*) pkg-config --exists "$what" || { echo "no $what for pkg-config"; return 0; } ;;
    esac
  done 2> /dev/null
  return 1
}
passed=0 asked=0 red=0
for i in "${!NAMES[@]}"; do
  name=${NAMES[$i]}
  [ $# = 0 ] || case " $* " in *" $name "*) ;; *) continue ;; esac
  asked=$((asked + 1)); log=$OUT/$name.log; from=$SECONDS
  # A variable a need names inside a path may be unset: it then lacks that variable, named before the path.
  if why=$(lacks "${NEEDS[$i]}"); then verdict="NOT RUN ($why)"; red=1
  elif timeout -k 10 "${LIMITS[$i]}" bash -c "${COMMANDS[$i]}" > "$log" 2>&1 < /dev/null; then verdict=PASS; passed=$((passed + 1))
  else verdict="FAIL (status $?, $log)"; red=1; fi
  printf '%-13s %4ss  %s\n' "$name" $((SECONDS - from)) "$verdict" | tee -a "$OUT/verdicts.txt"
done
echo "$passed of $asked judges passed" | tee -a "$OUT/verdicts.txt"
exit $red
