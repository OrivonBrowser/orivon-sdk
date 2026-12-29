#!/bin/bash
# x11perf.sh <out folder of tab.sh> <out>: every test of x11perf, once, against Xvfb here and in a tab; lists the tests
# that completed on one side and not the other. It judges that each request of the core protocol is carried out, not the
# pixels it draws. Ends with 0 only when both sides reached the end, the tab completed every test Linux did, and Linux
# completed no fewer than KEPT. The tests run in groups of 30, so that one that ends its program costs its group alone. Needs what
# tab.sh needs, x11perf here and x11perf in <out folder of tab.sh>/files/bin.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$here/../..
tab=$1; out=$(mkdir -p "$2" && cd "$2" && pwd)
x11perf -help 2>&1 | sed -n '/^    -dot /,$p' | awk '{ print $1 }' | grep '^-' > "$out/tests"
script="$out/run.sh"
{ echo 'cd /tmp'; xargs -n 30 < "$out/tests" | while read -r group; do echo "x11perf -repeat 1 -reps 1 $group 2>&1"; done; echo 'echo END-OF-X11PERF'; } > "$script"
KEPT=${KEPT:-351}
rm -rf "$out/linux.txt" "$out/linux.done" "$out/tab.done" "$out/tab"
dir=$(mktemp -d); [ "$(id -u)" != 0 ] || chown orv "$dir"
{ echo 'Xvfb :92 -screen 0 800x600x24 -nolisten tcp -fp built-ins > /dev/null 2>&1 & server=$!'; echo 'sleep 2'; echo 'export DISPLAY=:92'; cat "$script"; echo 'kill $server'; } > "$dir/run.sh"
bash "${BW_ROOT:?the C library}/libc/test.sh" --run "$dir" timeout -k 5 900 sh "$dir/run.sh" > "$out/linux.txt" 2>&1 || true
rm -rf "$dir"
cp "$script" "$tab/files/bin/x11perf.sh"
mapfile -t env < <(cd "$ui" && node --input-type=module -e "import { environment } from './serve/x11.js'; for (const [k, v] of Object.entries(environment)) console.log('--env\n' + k + '=' + v)")
# The tab's output is read when the steps end: they wait for the tests' last line, for as long as they may take.
printf '[{"type":"expect","text":"END-OF-X11PERF","limit":850000},{"type":"sleep","ms":500}]' > "$out/steps.json"
node "$ui/tests/run/open.mjs" "${XSESSION:?the built xsession}" --files "$tab/files" --out "$out/tab" --script "$out/steps.json" --timeout 900 "${env[@]}" --env PATH=/orivon/app/bin:/bin:/usr/bin -- /bin/sh /orivon/app/bin/x11perf.sh > "$out/tab.log" 2>&1 || true
for side in linux tab; do
  from=$out/linux.txt; [ $side = linux ] || from=$out/tab/output.txt
  sed -n 's/^.*reps @.*sec): \(.*\)$/\1/p' "$from" | sort > "$out/$side.done"
done
echo "Linux completed $(wc -l < "$out/linux.done"), the tab $(wc -l < "$out/tab.done")"
comm -23 "$out/linux.done" "$out/tab.done" | sed 's/^/only on Linux: /' | head -40
comm -13 "$out/linux.done" "$out/tab.done" | sed 's/^/only in the tab: /' | head -40
rc=0
for side in linux tab; do
  from=$out/linux.txt; [ $side = linux ] || from=$out/tab/output.txt
  grep -qs END-OF-X11PERF "$from" || { echo "FAIL $side: the tests did not reach their end"; rc=1; }
done
[ "$(wc -l < "$out/linux.done")" -ge "$KEPT" ] || { echo "FAIL Linux completed $(wc -l < "$out/linux.done") tests, $KEPT are kept"; rc=1; }
[ -z "$(comm -23 "$out/linux.done" "$out/tab.done")" ] || { echo "FAIL tests of Linux did not complete in the tab"; rc=1; }
exit $rc
