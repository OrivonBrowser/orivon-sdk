#!/bin/bash
# run.sh <out folder> [probe...]: builds each probe, runs it on this computer and in a tab of Orivon, and prints
# `ok <claim id>` where both say the same, `not ok <claim id> <what each said>` where they do not.
# A .wasm is run in Orivon by ../run-one.sh.
set -u
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "$1" && cd "$1" && pwd); shift
[ $# -gt 0 ] || set -- cairo data glib images sound text more added
run_one=$here/../run-one.sh
bash "$here/build.sh" "$out" "$@" >&2
bash "$here/inputs.sh" "$out/files" >&2
# The programs that open a window are judged under Weston.
export XDG_RUNTIME_DIR=$out/runtime; mkdir -p -m 700 "$XDG_RUNTIME_DIR"
weston --backend=headless --socket=probe --idle-time=0 > "$out/weston.log" 2>&1 & weston=$!
trap 'kill $weston 2> /dev/null' EXIT
sleep 2
# Waited for, since a slow computer is still at work when its first picture stands.
echo '[{"type":"expect","text":"ended with","limit":120000}]' > "$out/end.json"; chmod a+r "$out/end.json"
# What a site declares to listen and to take datagrams, as docs/site-linux-libraries.md says.
net='{"net":{"tcp":{"listen":{"network":["45871"]}},"udp":{"bind":{"network":["45872"]},"send":["127.0.0.1:45872"]}}}'
for p in "$@"; do
	[ -x "$out/linux/$p" ] && [ -f "$out/tab/$p.wasm" ] || { echo "not ok build.$p not built (see $out/work)"; continue; }
	mkdir -p "$out/$p/fc"
	node "$here/fcconf.mjs" "$out/files/usr/share/fonts" "$out/$p/fc" > "$out/$p/fc.conf"
	(cd "$out/$p" && PROBE_FONTDIR=$out/files/usr/share/fonts PROBE_EXTRA=$out/files/probe/extra/extra.ttf PROBE_SCHEMAS=$out/files/probe/schemas \
		PROBE_GRESOURCE=$out/files/probe/probe.gresource PROBE_TYPELIBS=$out/files/probe/typelib WAYLAND_DISPLAY=probe XCURSOR_PATH=/nonexistent LIBGL_ALWAYS_SOFTWARE=1 FONTCONFIG_FILE=$out/$p/fc.conf timeout -k 5 120 dbus-run-session -- "$out/linux/$p" $([ $p = images ] && echo "$out/files/probe/img") $([ $p = added ] && echo "$out/files/probe") > "$out/$p/linux.txt" 2> "$out/$p/linux.err")
	# A site whose files folder is the data folder has XKB_CONFIG_ROOT set by the build; this one mirrors the root.
	bash "$run_one" "$out/tab/$p.wasm" --script "$out/end.json" $([ $p = added ] && echo /orivon/app/probe) $([ $p = sdlnet ] && echo --capabilities "$net") $([ $p = data ] && echo --env XKB_CONFIG_ROOT=/usr/share/X11/xkb) --files "$out/files" --out "$out/$p/tab" > "$out/$p/tab.txt" 2>&1
	node "$here/compare.mjs" "$out/$p/linux.txt" "$out/$p/tab.txt" "$out/$p/tab"
done
