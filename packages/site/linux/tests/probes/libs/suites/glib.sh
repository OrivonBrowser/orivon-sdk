#!/bin/bash
# glib.sh <glib source, the version of the sets> <out folder> [glib|gobject]: GLib's own test programs, each linked against
# the shipped libraries and run in a tab of Orivon (opened by ../../run-one.sh). Prints `ok <dir>/<test>` or `not ok <dir>/<test> <what>`.
# ONLY, an expression over "<dir> <test>", leaves the others out. The kind of build is fork unless ORIVON_BUILD says eh; a fork link rewrites the program and takes a while.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd); shift 2
[ $# -gt 0 ] || set -- glib gobject
sdk=$here/../../../../../../sdk/bin/orivon-sdk.js
run_one=$here/../../run-one.sh
eval "$(ORIVON_BUILD=${ORIVON_BUILD:-fork} node "$sdk" linux env 2> /dev/null)"
export src out sdk
echo '#define EXEEXT ""' > "$out/config.h"
# What GLib's meson.build adds to a test: a second source, the marshallers it generates, one source built four times.
for kind in header body; do glib-genmarshal --prefix=test --valist-marshallers --include-header=marshalers.h --$kind --quiet "$src/gobject/tests/marshalers.list" > "$out/marshalers.$([ $kind = header ] && echo h || echo c)"; done
one () {
	local d=$1 n=$2 t=$src/$1/tests; local files=$t/$n.c
	[ -s "$out/$d-$n.wasm" ] && return
	case $d/$n in
		gobject/accumulator | gobject/signals) files="$files $out/marshalers.c" ;;
		gobject/defaultiface | gobject/dynamictype) files="$files $t/testmodule.c" ;;
		gobject/signals-refcount?) files="-DTESTNUM=${n#signals-refcount} $t/signals-refcount.c" ;;
	esac
	orivon-cc -O1 -w -I"$out" -I"$src" -I"$src/$d" -I"$src/glib" -DG_LOG_DOMAIN=\"$([ $d = glib ] && echo GLib || echo GLib-GObject)\" -UG_DISABLE_ASSERT -DSRCDIR=\".\" -o "$out/$d-$n.wasm" $files \
		$(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs gobject-2.0 gio-2.0 gmodule-2.0) -lm > "$out/$d-$n.log" 2>&1 || echo "not ok $d/$n no build: $(grep -m1 -E 'error' "$out/$d-$n.log" | cut -c1-200)"
}
export -f one
for d in "$@"; do
	for f in "$src/$d"/tests/*.c; do
		n=$(basename "$f" .c)
		# gpoll is a test of Windows; constructor loads a library it was built beside, and a program here is one file.
		case $n in *win32* | *helper* | *preload* | test-spawn-* | markup-collect.helper | gpoll | constructor | testmodule) continue ;; esac
		[ "$n" != signals-refcount ] || { for i in 1 2 3 4; do echo "$d $n$i"; done; continue; }
		grep -q '^main *(\|^int *main\|[^_]main *(int' "$f" && echo "$d $n"
	done
done > "$out/list"
[ -z "${ONLY:-}" ] || grep -E "$ONLY" "$out/list" > "$out/list.only" && mv "$out/list.only" "$out/list"
xargs -a "$out/list" -n 2 -P ${JOBS:-2} bash -c 'one "$0" "$1"'
# The programs a test starts.
helpers () { for h in test-spawn-echo testing-helper; do [ -s "$out/$h.wasm" ] || orivon-cc -O1 -w -DG_LOG_DOMAIN=\"GLib\" -I"$out" -I"$src" -I"$src/glib" -o "$out/$h.wasm" "$src/glib/tests/$h.c" $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs glib-2.0) > "$out/$h.log" 2>&1 || echo "not ok helper.$h no build"; done; }
case " $* " in *" glib "*) helpers ;; esac
# The files a test reads, shipped with its site: a site with files also has a filesystem to write in.
for d in "$@"; do mkdir -p "$out/files-$d"; echo data > "$out/files-$d/README"; find "$src/$d/tests" -mindepth 1 -maxdepth 1 ! -name '*.[ch]' ! -name 'meson.build' -exec cp -r {} "$out/files-$d/" \;; done
case " $* " in *" glib "*) for h in test-spawn-echo testing-helper; do cp "$out/$h.wasm" "$out/files-glib/$h"; done ;; esac
# Those that look for a helper beside themselves are files of the site too, started by a program that does nothing else.
printf '#include <stdio.h>\n#include <unistd.h>\nint main (int c, char **v) { execv (v[1], v + 1); perror (v[1]); return 127; }\n' > "$out/start.c"
[ -s "$out/start.wasm" ] || orivon-cc -O1 "$out/start.c" -o "$out/start.wasm"
for n in spawn-singlethread spawn-multithreaded; do [ ! -s "$out/glib-$n.wasm" ] || cp "$out/glib-$n.wasm" "$out/files-glib/$n"; done
node -e '
const fs = require("node:fs"), [out] = process.argv.slice(1)
const runs = fs.readFileSync(`${out}/list`, "utf8").trim().split("\n").map((l) => l.split(" ").join("-")).filter((n) => fs.existsSync(`${out}/${n}.wasm`))
  .filter((n) => !fs.existsSync(`${out}/run/${n}/result.json`))
  .map((n) => ({ name: n, ...(/^glib-spawn-.*thread/.test(n) ? { program: `${out}/start.wasm`, args: [`/orivon/app/${n.slice(5)}`, "--tap"] } : { program: `${out}/${n}.wasm`, args: ["--tap"] }), files: `${out}/files-${n.split("-")[0]}`, env: { G_TEST_SRCDIR: "/orivon/app", G_TEST_BUILDDIR: "/orivon/app" }, out: `${out}/run/${n}`, size: "640x480", timeout: 60, steps: [{ type: "ended", limit: 19000 }] }))
fs.writeFileSync(`${out}/many.json`, JSON.stringify(runs))
' "$out"
# A second call runs only what has no result yet.
OTIME=${OTIME:-1800} bash "$run_one" --many "$out/many.json" > "$out/run.log" 2>&1
node "$here/tap.mjs" "$out"
