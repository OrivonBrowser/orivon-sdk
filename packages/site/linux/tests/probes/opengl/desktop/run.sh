#!/bin/bash
# run.sh [name...]: builds the probes of this folder's gl/ with the released kit and sets (libgl, eh) and for this computer
# (KIND=fork: that kind of the set) against Mesa, runs both (the tab is Orivon's, by ../../run-one.sh) and prints one line a case. OUT keeps what was made.
# Needs: ORIVON_LINUX_CACHE, SDK (orivon-sdk.js), gcc with libGL, libEGL and libGLU.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=${OUT:-$(mktemp -d)}; mkdir -p "$out"
gl=${GLDIR:-$here/gl}; names=${*:-$(cd "$gl" && ls *.c | sed 's/\.c$//')}
eval "$(ORIVON_BUILD=${KIND:-eh} node "${SDK:?}" linux env)"
export PKG_CONFIG=orivon-pkg-config
# LIBGL_PREFIX: a prefix whose libraries stand before the released ones, to judge a changed libGL.
[ -n "${LIBGL_PREFIX:-}" ] && export ORIVON_PKG_CONFIG_LIBDIR="$LIBGL_PREFIX/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR"
echo '[{"type": "expect", "text": "done", "limit": '"$(( ${PTIME:-100} * 900 ))"'}]' > "$out/done.json"
for n in $names; do
  tab="glu gl" pc="-lGLU -lGL -lEGL" x=
  # A GLUT program has a window: on this computer under an X server of its own.
  grep -q freeglut.h "$gl/$n.c" && tab="glut glu gl" pc="-lglut $pc" x="xvfb-run -a"
  # Before the -L of the released sets, which the other libraries name first.
  orivon-cc -O1 -I"$here/gl" "$gl/$n.c" ${LIBGL_PREFIX:+-L"$LIBGL_PREFIX/lib"} $($PKG_CONFIG --static --cflags --libs $tab) -lm $([ "${KIND:-eh}" = fork ] || echo -lunwind) -o "$out/$n.wasm" 2> "$out/$n.build" || { echo "not ok $n build $(head -3 "$out/$n.build")"; }
  gcc -O1 -I"$here/gl" "$gl/$n.c" -o "$out/$n.linux" $pc -lm 2> "$out/$n.gcc" || { echo "not ok $n linux build $(head -3 "$out/$n.gcc")"; continue; }
  EGL_PLATFORM=surfaceless $x timeout -k 5 60 "$out/$n.linux" > "$out/$n.linux.txt" 2> "$out/$n.linux.err"
done
chmod -R a+rwX "$out"
# Two programs at a time: each has a browser of its own.
printf '%s\n' $names | RUN="$here/../../run-one.sh" OUT="$out" xargs -P 2 -I{} sh -c 'for again in 1 2 3; do bash "$RUN" "$OUT/{}.wasm" --script "$OUT/done.json" --size 200x150 --timeout "${PTIME:-100}" --out "$OUT/{}" > "$OUT/{}.orun" 2>&1; grep -q ^CASE "$OUT/{}/output.txt" 2> /dev/null && break; done'
for n in $names; do node "$here/judge.mjs" "$out/$n.linux.txt" "$out/$n/output.txt" "$n"; done
