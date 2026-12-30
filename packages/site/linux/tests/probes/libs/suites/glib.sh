#!/bin/bash
# glib.sh <glib source, the version of the sets> <out folder> [glib|gobject]: GLib's own test programs, each linked against
# the shipped libraries and run in a tab of Orivon (opened by ../../run-one.sh). Prints `ok <dir>/<test>` or `not ok <dir>/<test> <what>`.
# The kind of build is fork unless ORIVON_BUILD says eh; a fork link rewrites the program and takes a while.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd); shift 2
[ $# -gt 0 ] || set -- glib gobject
sdk=$here/../../../../../../sdk/bin/orivon-sdk.js
run_one=$here/../../run-one.sh
eval "$(ORIVON_BUILD=${ORIVON_BUILD:-fork} node "$sdk" linux env 2> /dev/null)"
export src out sdk
: > "$out/config.h"
one () {
	local d=$1 n=$2
	[ -s "$out/$d-$n.wasm" ] && return
	orivon-cc -O1 -w -I"$out" -I"$src" -I"$src/$d" -DG_LOG_DOMAIN=\"GLib\" -DSRCDIR=\".\" -o "$out/$d-$n.wasm" "$src/$d/tests/$n.c" \
		$(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs gobject-2.0 gio-2.0 gmodule-2.0) -lm > "$out/$d-$n.log" 2>&1 || echo "not ok $d/$n no build: $(grep -m1 -E 'error' "$out/$d-$n.log" | cut -c1-200)"
}
export -f one
for d in "$@"; do
	for f in "$src/$d"/tests/*.c; do
		n=$(basename "$f" .c)
		case $n in *win32* | *helper* | *preload* | test-spawn-* | markup-collect.helper) continue ;; esac
		grep -q '^main *(\|^int *main\|[^_]main *(int' "$f" && echo "$d $n"
	done
done > "$out/list"
xargs -a "$out/list" -n 2 -P ${JOBS:-2} bash -c 'one "$0" "$1"'
# The files a test reads, shipped with its site: a site with files also has a filesystem to write in.
for d in "$@"; do mkdir -p "$out/files-$d"; echo data > "$out/files-$d/README"; find "$src/$d/tests" -mindepth 1 -maxdepth 1 ! -name '*.[ch]' ! -name 'meson.build' -exec cp -r {} "$out/files-$d/" \;; done
node -e '
const fs = require("node:fs"), [out] = process.argv.slice(1)
const runs = fs.readFileSync(`${out}/list`, "utf8").trim().split("\n").map((l) => l.split(" ").join("-")).filter((n) => fs.existsSync(`${out}/${n}.wasm`))
  .filter((n) => !fs.existsSync(`${out}/run/${n}/result.json`))
  .map((n) => ({ name: n, program: `${out}/${n}.wasm`, args: ["--tap"], files: `${out}/files-${n.split("-")[0]}`, env: { G_TEST_SRCDIR: "/orivon/app", G_TEST_BUILDDIR: "/orivon/app" }, out: `${out}/run/${n}`, size: "320x240", timeout: 60, steps: [{ type: "ended", limit: 19000 }] }))
fs.writeFileSync(`${out}/many.json`, JSON.stringify(runs))
' "$out"
# A second call runs only what has no result yet.
OTIME=${OTIME:-1800} bash "$run_one" --many "$out/many.json" > "$out/run.log" 2>&1
node "$here/tap.mjs" "$out"
