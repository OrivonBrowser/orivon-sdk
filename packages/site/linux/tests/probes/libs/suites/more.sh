#!/bin/bash
# more.sh <folder of unpacked sources: pixman tiff libxml2 fribidi expat, the versions of the sets> <out folder>: the libraries'
# own test programs, linked with the shipped libraries (kind eh) and run in a tab of Orivon, one browser for all. A test judges
# itself: it ends with 0, or with 77 where it is left out. ONLY, an expression over "<library>-<test>". Expat's tests need a
# library built for them, so its sources are compiled in. LINUX=1 builds and runs the same programs on this computer.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$(cd "$1" && pwd); out=$(mkdir -p "$2/run" && cd "$2" && pwd)
sdk=$here/../../../../../../sdk/bin/orivon-sdk.js; run_one=$here/../../run-one.sh
if [ -z "${LINUX:-}" ]; then eval "$(ORIVON_BUILD=eh node "$sdk" linux env 2> /dev/null)"; cc=orivon-cc; pc="env PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static"; ext=.wasm
else cc=gcc; pc=pkg-config; ext=; fi
export cc out ext
mkdir -p "$out/inc/pixman" "$out/inc/tiff" "$out/inc/expat" "$out/inc/libxml2"
cat > "$out/inc/pixman/config.h" <<'C'
#define PACKAGE "pixman"
#define HAVE_STDINT_H 1
#define HAVE_UNISTD_H 1
#define HAVE_GETTIMEOFDAY 1
#define HAVE_SYS_MMAN_H 1
#define HAVE_MMAP 1
#define HAVE_GETPAGESIZE 1
#define HAVE_POSIX_MEMALIGN 1
#define HAVE_PTHREADS 1
#define HAVE_BUILTIN_CLZ 1
#define HAVE_GCC_VECTOR_EXTENSIONS 1
#define TLS __thread
#define SIZEOF_LONG __SIZEOF_LONG__
C
printf '#define HAVE_UNISTD_H 1\n#define JPEG_SUPPORT 1\n#define HAVE_STDINT_H 1\n#define HAVE_FCNTL_H 1\n#define HAVE_SYS_TYPES_H 1\n' > "$out/inc/tiff/tif_config.h"
printf '#define XML_NS 1\n#define XML_DTD 1\n#define XML_GE 1\n#define XML_CONTEXT_BYTES 1024\n#define HAVE_GETRANDOM 1\n#define BYTEORDER 1234\n#define HAVE_UNISTD_H 1\n#define PACKAGE_STRING "expat"\n' > "$out/inc/expat/expat_config.h"
printf '#define HAVE_STDINT_H 1\n#define HAVE_UNISTD_H 1\n#define HAVE_SYS_STAT_H 1\n#define HAVE_FCNTL_H 1\n#define HAVE_SYS_MMAN_H 1\n#define HAVE_PTHREAD_H 1\n#define HAVE_GLOB 1\n' > "$out/inc/libxml2/config.h"
: > "$out/jobs"
job () { echo "$*" >> "$out/jobs"; }   # job <library>-<test> <compiler arguments>
X=$src/pixman/test
for t in $(sed -n '/^TESTPROGRAMS/,/NULL/p' "$X/Makefile.sources" | grep -oE '[a-z0-9-]+' | grep -vE '^(TESTPROGRAMS|NULL|fence-image-self-test)$'); do
  job "pixman-$t" -DHAVE_CONFIG_H -I"$out/inc/pixman" -I"$src/pixman/pixman" "$X/$t.c" "$X/utils.c" "$X/utils-prng.c" $($pc --cflags --libs pixman-1) -lm -lpthread; done
X=$src/tiff/test
for t in ascii_tag long_tag short_tag strip_rw rewrite:rewrite_tag custom_dir custom_dir_EXIF_231 defer_strile_loading defer_strile_writing test_directory test_IFD_enlargement test_open_options test_append_to_strip test_ifd_loop_detection testtypes test_signed_tags; do
  f=$X/${t#*:}.c; [ "$t" = strip_rw ] && f="$f $X/strip.c $X/test_arrays.c"; case $t in *_tag | rewrite:* | custom_dir* ) f="$f $X/check_tag.c" ;; esac
  job "tiff-${t%:*}" -DSOURCE_DIR=\\\"/orivon/app\\\" -I"$out/inc/tiff" -I"$src/tiff/libtiff" $f $($pc --cflags --libs libtiff-4) -lm; done
for t in runtest testchar testdict testrecurse testlimits testparser runsuite; do job "libxml2-$t" -I"$out/inc/libxml2" -I"$src/libxml2" "$src/libxml2/$t.c" $($pc --cflags --libs libxml-2.0) -lm -lpthread; done
X=$src/fribidi/test/unicode-conformance
for t in BidiTest BidiCharacterTest; do job "fribidi-$t" "$X/$t.c" $($pc --cflags --libs fribidi); done
X=$src/expat/expat
job expat-runtests -DXML_TESTING -I"$out/inc/expat" -I"$X/lib" $(ls "$X"/lib/xml{parse,role,tok}.c "$X"/tests/*.c) -lm
[ -z "${ONLY:-}" ] || { grep -E "^[^ ]*($ONLY)[^ ]* " "$out/jobs" > "$out/jobs.only"; mv "$out/jobs.only" "$out/jobs"; }
build () { local n=${1%% *}; [ -s "$out/$n$ext" ] || eval "$cc -O1 -w -D_GNU_SOURCE -o '$out/$n$ext' ${1#* }" > "$out/$n.log" 2>&1 || echo "not ok suite.${n/-/.} no build: $(grep -m1 -E 'error|undefined' "$out/$n.log" | cut -c1-180)"; }
export -f build
tr '\n' '\0' < "$out/jobs" | xargs -0 -n 1 -P "${JOBS:-2}" bash -c 'build "$0"'
mkdir -p "$out/files-tiff" "$out/files-fribidi"; cp -r "$src/tiff/test/images" "$out/files-tiff/" 2> /dev/null; cp "$src"/fribidi/test/unicode-conformance/*.txt "$out/files-fribidi/"
mkdir -p "$out/files-libxml2"; cp -r "$src/libxml2/test" "$src/libxml2/result" "$out/files-libxml2/"
node -e '
const fs = require("node:fs"), [out] = process.argv.slice(1)
const args = { "fribidi-BidiTest": ["BidiTest.txt"], "fribidi-BidiCharacterTest": ["BidiCharacterTest.txt"] }
const runs = fs.readFileSync(`${out}/jobs`, "utf8").trim().split("\n").map((l) => l.split(" ")[0]).filter((n) => fs.existsSync(`${out}/${n}.wasm`) && !fs.existsSync(`${out}/run/${n}/result.json`)).map((n) => {
  const files = `${out}/files-${n.split("-")[0]}`
  return { program: `${out}/${n}.wasm`, args: args[n] ?? [], ...(fs.existsSync(files) ? { files } : {}), out: `${out}/run/${n}`, size: "640x480", timeout: 400, steps: [{ type: "ended", limit: 19999 }] }
})
for (const run of runs) { fs.writeFileSync(`${run.out}.json`, JSON.stringify([{ type: "expect", text: "ended with", limit: 380000 }])); run.script = `${run.out}.json`; delete run.steps }
fs.writeFileSync(`${out}/many.json`, JSON.stringify(runs))
' "$out"
chmod -R a+rwX "$out"
if [ -n "${LINUX:-}" ]; then
  while read -r n _; do d=$out/files-${n%%-*}; [ -d "$d" ] || d=$out; a=; case $n in fribidi-*) a=${n#fribidi-}.txt ;; esac
    (cd "$d" && timeout 300 "$out/$n" $a > "$out/run/$n.txt" 2>&1; echo "linux ${n/-/.} $?"); done < "$out/jobs"; exit; fi
OTIME=${OTIME:-3000} bash "$run_one" --many "$out/many.json" > "$out/run.log" 2>&1
while read -r n _; do
  [ -s "$out/$n.wasm" ] || continue
  code=$(node -e 'try { const r = JSON.parse(require("fs").readFileSync(process.argv[1])); console.log(r.exit?.signal ?? r.exit?.code ?? `no end: ${r.error}`) } catch { console.log("not run") }' "$out/run/$n/result.json")
  case $code in 0) echo "ok suite.${n/-/.}" ;; 77) echo "ok suite.${n/-/.} # left out by itself" ;; *) echo "not ok suite.${n/-/.} $code: $(grep -v 'ended with' "$out/run/$n/output.txt" 2> /dev/null | tail -2 | tr '\n' ' ' | cut -c1-240)" ;; esac
done < "$out/jobs"
