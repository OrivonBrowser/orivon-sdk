#!/bin/bash
# all.sh [folder...]: runs the probes of each folder (all of those below that run by themselves, when none is named) and prints a
# line a folder. ENV: ORIVON, a built browser checkout; ORIVON_LINUX_CACHE, the kit and the sets; OUT, where to work (kept, a
# folder each with its log.txt); JOBS, folders side by side (default 1; each tab is a browser); PROBE_USER, see run-one.sh.
set -u
here=$(cd "$(dirname "$0")" && pwd)
export SDK=${SDK:-$here/../../../../sdk/bin/orivon-sdk.js}
all="cli data display gpulife gtk3/tab hostile libs opengl/desktop opengl/es opengl/glsl opengl/loaders opengl/webgl-differences session sets/fork shell sound vulkan/draw x11core"

# kit <fork|eh> <command...>: the command with the variables of `orivon-sdk linux env`.
kit () {
  (
    export ORIVON_BUILD=$1; shift
    vars=$(node "$SDK" linux env) || exit 1
    eval "$vars"
    "$@"
  )
}

folder () { # folder <name> <work folder>
  local p=$here/$1 o=$2
  case $1 in
    cli) sh "$p/run.sh" ;;
    data) bash "$p/run.sh" "$o" tab; cat "$o"/{data,dnd1,dnd2,drop,page}/output.txt ;;
    display) bash "$p/run.sh" "$o/run"; kit fork bash "$p/wire.sh" "$o/wire" ;;
    gpulife) bash "$p/run.sh" "$o" ;;
    gtk3/tab) bash "$p/run.sh" "$o" ;;
    hostile) kit fork bash "$p/build.sh" wasm "$o/built" && bash "$p/run.sh" "$o/built" "$o/out" ;;
    libs) bash "$p/run.sh" "$o" ;;
    opengl/desktop | opengl/glsl) OUT=$o bash "$p/run.sh" ;;
    opengl/es) kit eh bash "$p/run.sh" "$o"; grep -ha '^ok ' "$o"/*/output.txt ;;
    opengl/loaders) bash "$p/run.sh" "$o"; grep -ha '^ok ' "$o"/*/output.txt ;;
    opengl/webgl-differences) kit fork sh "$p/gl.sh" "$o/gl"; kit eh sh "$p/es3.sh" "$o/es3"; kit eh sh "$p/tf.sh" "$o/tf" ;;
    session) OUT=$o/run bash "$p/run.sh"; kit fork bash "$p/pickers.sh" "$o/pickers" ;;
    sets/fork) bash "$p/resume.sh" ;;
    shell) bash "$p/run.sh" "$o" ;;
    sound) bash "$p/run.sh" "$o" ;;
    vulkan/draw) kit eh bash "$p/build.sh" "$o" && kit eh bash "$p/../limits/closed.sh" "$o"; cat "$o"/*.judge ;;
    x11core) bash "$p/run.sh" "$o" ;;
    *) echo "not ok all.$1 has no command here: see README.md"; return 2 ;;
  esac
}

one () {
  local o=$OUT/${1//\//-} started=$SECONDS status
  mkdir -p "$o"
  folder "$1" "$o" > "$o/log.txt" 2>&1; status=$?
  printf '%-26s ok %-5s not ok %-4s exit %s  %ss  %s\n' "$1" "$(grep -acE '^ok ' "$o/log.txt")" "$(grep -acE '^not ok ' "$o/log.txt")" \
    "$status" "$((SECONDS - started))" "$o/log.txt"
  [ "$status" = 0 ] && ! grep -aq '^not ok ' "$o/log.txt"
}

: "${ORIVON:?a built browser checkout}"
OUT=$(mkdir -p "${OUT:-${TMPDIR:-/tmp}/probes}" && cd "${OUT:-${TMPDIR:-/tmp}/probes}" && pwd)
# The tab runs as another user: what the builds make must be open to it, and it needs a folder of its own to write in.
if [ -n "${PROBE_USER:-}" ]; then umask 000; chmod 777 "$OUT"; export TMPDIR=$OUT/tmp; mkdir -p "$TMPDIR"; fi
[ $# -gt 0 ] || set -- $all
export here OUT all
export -f kit folder one
printf '%s\n' "$@" | xargs -P "${JOBS:-1}" -I{} bash -c 'one "$1"' _ {}
