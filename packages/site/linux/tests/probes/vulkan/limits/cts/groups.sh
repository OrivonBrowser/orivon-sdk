#!/bin/bash
# groups.sh <deqp-vk built for wasm> <VK-GL-CTS checkout> <out> <group>...: every mustpass case of each group (as
# api.info, or one case's full name without dEQP-VK.) in Orivon, a line of totals each.
here=$(cd "$(dirname "$0")" && pwd)
deqp=$1 cts=$2; out=$(mkdir -p "$3" && cd "$3" && pwd); shift 3
for g in "$@"; do
  cat "$cts"/external/vulkancts/mustpass/main/vk-default/*.txt | grep -E "^dEQP-VK\.$g(\.|$)" > "$out/$g.txt"
  bash "$here/../../draw/cts/shard.sh" "$deqp" "$cts/external/vulkancts/data/vulkan" "$out/$g.txt" "$out/$g" > /dev/null 2>&1
  echo "$g ($(grep -c . "$out/$g.txt") cases): $(awk -F'\t' '{n[$2]++} END {for (s in n) printf "%s %d ", s, n[s]}' "$out/$g/results")"
done
