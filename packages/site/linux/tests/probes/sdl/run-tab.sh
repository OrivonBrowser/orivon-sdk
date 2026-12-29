#!/bin/bash
# run-tab.sh <program.wasm> <out.txt> <linux output>: the calls program in Orivon, skipping what ends it on Linux, and
# then each call that ends it here, again from the first call, so that both sides have made the same calls before each one.
run_one=$(cd "$(dirname "$0")/.." && pwd)/run-one.sh
skip=$(awk '{print $3}' "$3.skip" | paste -sd,); : > "$2.crash"
for i in $(seq 1 40); do
  rm -rf "$2.d"; OTIME=200 bash "$run_one" "$1" 0 "$skip" --size 800x600 --out "$2.d" > "$2.log" 2>&1
  cp "$2.d/output.txt" "$2" 2>/dev/null
  grep -q '^END' "$2" && break
  last=$(grep '^DO ' "$2" | tail -1); [ -n "$last" ] || { echo "NOTHING"; break; }
  echo "$last" >> "$2.crash"; skip=${skip:+$skip,}$(echo "$last" | cut -d' ' -f2)
done
