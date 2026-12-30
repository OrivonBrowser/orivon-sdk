#!/bin/bash
# small.sh <folder of unpacked sources: zlib libpng pcre2, the versions of the sets> <out folder>: the libraries' own test
# programs against the shipped libraries, on this computer's build of the same program as the judge.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd)
sdk=$here/../../../../../../sdk/bin/orivon-sdk.js
run_one=$here/../../run-one.sh
eval "$(ORIVON_BUILD=fork node "$sdk" linux env 2> /dev/null)"
mkdir -p "$out/files"
cp "$src/libpng/pngtest.png" "$src"/pcre2/testdata/testinput{1,4} "$out/files/"
printf '[{"type":"ended","limit":19000}]' > "$out/steps.json"
tab () { # tab <name> <args>...
	local n=$1; shift
	bash "$run_one" "$out/$n.wasm" --files "$out/files" --script "$out/steps.json" --out "$out/$n" -- "$@" > "$out/$n.run" 2>&1
	cp "$out/$n/output.txt" "$out/$n.tab" 2> /dev/null
}
orivon-cc -O1 -w "$src/zlib/test/example.c" -o "$out/zlib.wasm" -lz && tab zlib /tmp/example.gz
grep -q 'inflate with dictionary: hello, hello!' "$out/zlib.tab" && echo "ok suite.zlib.example" || echo "not ok suite.zlib.example $(tail -2 "$out/zlib.tab" | tr '\n' ' ')"
orivon-cc -O1 -w "$src/libpng/pngtest.c" -o "$out/png.wasm" $(PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --cflags --libs libpng) -lm && tab png pngtest.png /tmp/pngout.png
grep -q 'libpng passes test' "$out/png.tab" && echo "ok suite.libpng.pngtest" || echo "not ok suite.libpng.pngtest $(tail -3 "$out/png.tab" | tr '\n' ' ')"
orivon-cc -O1 -w -DHAVE_CONFIG_H -DHAVE_UNISTD_H -DHAVE_STRERROR -DHAVE_MEMMOVE -DPCRE2_CODE_UNIT_WIDTH=8 -DSUPPORT_PCRE2_8 -DSUPPORT_UNICODE -DPCRE2_STATIC -I"$out" -I"$src/pcre2/src" "$src/pcre2/src/pcre2test.c" -o "$out/pcre2.wasm" -lpcre2-posix -lpcre2-8 > "$out/pcre2.log" 2>&1
[ -f "$out/pcre2.wasm" ] || echo "not ok suite.pcre2 no build: $(grep -m1 error "$out/pcre2.log")"
for n in 1 4; do
	[ -f "$out/pcre2.wasm" ] || break
	tab pcre2 -q testinput$n
	# The runner decodes what a program writes as UTF-8, so the expected bytes are decoded the same way; its own last line,
	# the exit code, is not the test's output.
	# The page logs what a program writes chunk by chunk, so a long line may arrive as two: line ends are not compared.
	cmp -s <(grep -v 'ended with exit code' "$out/pcre2.tab" | tr -d '\n') <(node -e 'process.stdout.write(require("fs").readFileSync(process.argv[1]).toString("utf8"))' "$src/pcre2/testdata/testoutput$n" | tr -d '\n') && { echo "ok suite.pcre2.test$n"; continue; }
	diff <(grep -v 'ended with exit code' "$out/pcre2.tab") <(node -e 'process.stdout.write(require("fs").readFileSync(process.argv[1]).toString("utf8"))' "$src/pcre2/testdata/testoutput$n") > "$out/pcre2-$n.diff" && echo "ok suite.pcre2.test$n" || echo "not ok suite.pcre2.test$n $(wc -l < "$out/pcre2-$n.diff") lines differ: $(head -3 "$out/pcre2-$n.diff" | tr '\n' ' ' | cut -c1-200)"
done
