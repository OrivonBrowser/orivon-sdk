#!/bin/bash
# added.sh <curl source, the version of libs/curl.sh> <out folder>: a library no set holds, built with the CMake line of
# docs/site-linux-libraries.md as it stands there, into a copy of the sets; then its own program fetches a file over HTTP in a
# tab of Orivon (opened by ../run-one.sh).
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$(cd "$1" && pwd); out=$(mkdir -p "$2" && cd "$2" && pwd)
root=$here/../../../../../..
run_one=$here/../run-one.sh
sdk=$root/packages/sdk/bin/orivon-sdk.js
line=$(grep -m1 '^cmake -S \. -B out' "$root/docs/site-linux-libraries.md" | sed 's/ *# a CMake project$//')
# The sets are shared: the library goes into a copy of the fork set.
have=$(ORIVON_BUILD=fork node "$sdk" linux env 2> /dev/null | sed -n "s/^export ORIVON_LIBS='\(.*\)'$/\1/p")
copy=$out/cache/$(basename "$have"); mkdir -p "$copy"; [ -d "$copy/fork" ] || cp -a "$have/fork" "$copy/"
for part in compiler kit runtime downloads; do ln -sfn "$(dirname "$have")/$part" "$out/cache/$part"; done
export ORIVON_LINUX_CACHE=$out/cache
eval "$(ORIVON_BUILD=fork node "$sdk" linux env 2> /dev/null)"
(cd "$src" && rm -rf out && eval "${line/cmake -S . -B out/cmake -S . -B out -DCURL_ENABLE_SSL=OFF -DCURL_USE_LIBPSL=OFF}") > "$out/build.log" 2>&1 \
	&& echo "ok docs.add.cmake" || echo "not ok docs.add.cmake see $out/build.log"
PKG_CONFIG_LIBDIR=$ORIVON_PKG_CONFIG_LIBDIR pkg-config --static --libs libcurl > /dev/null && echo "ok docs.add.pkg-config" || echo "not ok docs.add.pkg-config"
cp "$ORIVON_PREFIX/bin/curl" "$out/curl.wasm"
mkdir -p "$out/srv"; echo "probe over http" > "$out/srv/x.txt"
python3 -m http.server 45871 --bind 127.0.0.1 -d "$out/srv" > "$out/srv.log" 2>&1 & server=$!
trap 'kill $server' EXIT
sleep 1
echo '[{"type":"ended","limit":19000}]' > "$out/steps.json"
bash "$run_one" "$out/curl.wasm" --capabilities '{"net":{"tcp":{"connect":["127.0.0.1:45871"]}}}' --script "$out/steps.json" --out "$out/tab" -- -sS http://127.0.0.1:45871/x.txt > "$out/tab.txt" 2>&1
grep -q '^probe over http' "$out/tab.txt" && echo "ok docs.add.runs" || echo "not ok docs.add.runs see $out/tab.txt"
