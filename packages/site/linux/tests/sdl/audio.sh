#!/bin/bash
# audio.sh: SDL's sound programs against a real PulseAudio daemon with a null sink, built for this machine and for the host
# (over TCP): testaudioinfo must print the same, and loopwave must be heard on the sink's monitor. As root it needs the user orv.
# Needs sdl2 built (linux and wasm) with pulse.sh's libraries, pulseaudio and pulseaudio-utils.
. "$(dirname "$0")/../../libs/sdl-common.sh"
set +e
D=$(mktemp -d); chmod 755 "$D"; own "$D"; PORT=47130; as=; [ "$(id -u)" != 0 ] || as="runuser -u orv --"
$as env HOME="$D" XDG_RUNTIME_DIR="$D" timeout 200 pulseaudio -n --exit-idle-time=-1 -L module-null-sink -L "module-native-protocol-tcp auth-anonymous=1 port=$PORT" -L "module-native-protocol-unix auth-anonymous=1 socket=$D/native" > "$D/daemon.log" 2>&1 &
daemon=$!; sleep 2; export PULSE_SERVER=unix:$D/native
T=$W/build/sdl/$KIND/sdl2-wasm/build/test; L=${SDL_OUT_LINUX:-$W/build/sdl-linux}/$KIND/sdl2-linux/build/test
wasm_of () { [ -f "$T/$1.wasm" ] && echo "$1.wasm" || echo "$1"; }
host () { (cd "$T" && timeout -k 3 "$1" node --experimental-wasm-exnref "$SHIM/scripts/wasix-run.mjs" --dir "$T" --cwd / --env PULSE_SERVER=tcp:127.0.0.1:$PORT --env SDL_AUDIODRIVER=pulseaudio "$(wasm_of "$2")" "${@:3}"); }
(cd "$L" && SDL_AUDIODRIVER=pulseaudio timeout 60 ./testaudioinfo) > "$D/linux.out" 2>&1
host 100 testaudioinfo > "$D/host.out" 2>&1
status=0; diff "$D/linux.out" "$D/host.out" && echo "audio: testaudioinfo prints the same $(wc -l < "$D/linux.out") lines" || status=1
host 30 loopwave sample.wav > "$D/loop.out" 2>&1 &
sleep 12; timeout 4 parec -d null.monitor --raw --format=s16le --rate=44100 --channels=2 > "$D/heard.raw"
python3 -I -c 'import array,sys; a=array.array("h",open(sys.argv[1],"rb").read()); loud=max(map(abs,a)) if a else 0; print("audio: loopwave heard, peak %d" % loud); sys.exit(loud == 0)' "$D/heard.raw" || status=1
[ $status = 0 ] || head -8 "$D/loop.out"
wait %2; kill $daemon; rm -rf "$D"; exit $status
