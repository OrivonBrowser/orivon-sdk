#!/bin/bash
# shard.sh <built folder> <egl|gles2|gles3> <caselist> <out folder>: the cases of the list in one tab of Orivon. The tab is opened
# in ../run.sh. Leaves <out>/results.tsv: case, result.
set -eu
built=${1:?}; module=${2:?}; list=$(realpath "${3:?}"); mkdir -p "${4:?}"; out=$(realpath "$4")
dir=$built/wasm/modules/$module
rm -rf "$out/files"; mkdir -p "$out/files"; cp "$list" "$out/files/cases.txt"; [ ! -d "$dir/$module" ] || cp -r "$dir/$module" "$out/files/"
chmod -R a+rwX "$out"
echo '[{"type":"expect","text":"DONE!","limit":900000}]' > "$out/end.json"
bash "$(dirname "$0")/../../../run-one.sh" "$dir/deqp-$module" --files "$out/files" --script "$out/end.json" --timeout "${SECONDS_LIMIT:-900}" --size 400x300 --out "$out/run" -- \
  --deqp-caselist-file=cases.txt --deqp-surface-type=pbuffer --deqp-surface-width=256 --deqp-surface-height=256 --deqp-gl-config-name=rgba8888d24s8ms0 \
  --deqp-log-images=disable --deqp-log-shader-sources=disable --deqp-log-filename=/tmp/log.qpa > "$out/open.log" 2>&1 || true
python3 -I - "$out" <<'PY'
import re, sys
out = sys.argv[1]
case = None
with open(out + '/results.tsv', 'w') as f:
    for line in open(out + '/run/output.txt', errors='replace'):
        m = re.match(r"Test case '(.*)'\.\.", line)
        if m:
            case = m[1]
            continue
        m = re.match(r"\s+(Pass|Fail|QualityWarning|CompatibilityWarning|NotSupported|InternalError|ResourceError|Crash|Timeout)\b ?(.*)", line)
        if m and case:
            f.write(f'{case}\t{m[1]}\t{m[2]}\n')
            case = None
    if case:
        f.write(f'{case}\tHang\t\n')
PY
echo "$(basename "$out"): $(cut -f2 "$out/results.tsv" | sort | uniq -c | tr '\n' ' ') of $(wc -l < "$list")"
