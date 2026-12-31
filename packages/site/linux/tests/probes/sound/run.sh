#!/bin/bash
# run.sh <out folder> [linux|orivon|both] [probe...]: builds the sound probes and runs them, on this computer against its
# PulseAudio and in an Orivon tab. Needs SDK (orivon-sdk.js) and ORIVON_LINUX_CACHE, ORIVON (a built browser) for the tab,
# PULSE_SERVER (a daemon with a null sink whose monitor a remapped source gives back: module-null-sink and
# module-remap-source master=null.monitor, set as the default source), pulseaudio-utils, sox, alsa and pulse headers.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
out=$(mkdir -p "$1" && cd "$1" && pwd); side=${2:-both}; shift; [ $# -gt 0 ] && shift
probes=${*:-pa_api play many alsa_api delay mic micgone drift kill tput pa_more alsa_trace alsa_rest pa_exit beeps}
sdk=${SDK:?the path of orivon-sdk.js}

libs () { case $1 in alsa_api | delay | alsa_trace | alsa_rest) echo alsa ;; beeps) echo libpulse-simple libpulse ;; pa_more) echo libpulse libpulse-simple ;; play | mic | micgone | kill) echo libpulse-simple libpulse ;; *) echo libpulse ;; esac }
args () { case $1 in play) echo plan.txt 0.4 3 ;; drift) echo 45 ;; many) echo 8 ;; esac }

# Every segment the speakers are asked to play: each format, each rate, each count of channels, and two swapped.
{ for f in $(seq 0 12); do echo "$f 48000 2"; done
  for r in 8000 11025 12000 16000 22050 24000 32000 44100 88200 96000 176400 192000; do echo "3 $r 2"; done
  for c in $(seq 1 8); do echo "3 48000 $c"; done; echo '3 48000 2 1'; } > "$out/plan.txt"

mkdir -p "$out/linux" "$out/wasm" "$out/files"; cp "$out/plan.txt" "$out/files/"
echo '[{"type":"sleep","ms":1000},{"type":"click","x":400,"y":300},{"type":"expect","text":"# done","limit":300000}]' > "$out/steps.json"
sox -n -r 48000 -c 2 -b 16 "$out/tone.wav" synth 600 sine 440 sine 660 vol 0.5
trap 'kill $(jobs -p) 2> /dev/null || true' EXIT
for p in $probes; do
  if [ "$side" != orivon ]; then
    cc -O1 -w "$here/$p.c" -o "$out/linux/$p" $(pkg-config --cflags --libs $(libs "$p")) -lm -lpthread
    case $p in mic*) paplay "$out/tone.wav" & ;; esac
    (cd "$out/files" && timeout 200 "$out/linux/$p" $(args "$p")) > "$out/linux/$p.out" 2>&1 || echo "not ok $p.ran exit $?" >> "$out/linux/$p.out"
    kill $(jobs -p) 2> /dev/null || true
  fi
  if [ "$side" != linux ]; then
    (eval "$(ORIVON_BUILD=fork node "$sdk" linux env)"; export ORIVON_BUILD=fork
      orivon-cc -O1 -w "$here/$p.c" -o "$out/wasm/$p.wasm" $(orivon-pkg-config --static --cflags --libs $(libs "$p")) -lm -lpthread)
    case $p in mic*) paplay "$out/tone.wav" & ;; esac
    case $p in beeps) parec --latency-msec=30 -d null.monitor --file-format=wav "$out/beeps.wav" & ;; esac
    OTIME=400 bash "$here/../run-one.sh" "$out/wasm/$p.wasm" $(args "$p") --files "$out/files" --script "$out/steps.json" --timeout 320 --out "$out/$p" > "$out/$p.log" 2>&1 || true
    kill $(jobs -p) 2> /dev/null || true; wait
    case $p in
      pa_more | alsa_trace | alsa_rest | pa_exit) ;;
      beeps) sleep 1; python3 "$here/judge_beeps.py" "$out/beeps.wav" "$out/$p/output.txt" ;;
      *) grep -E '^(ok|not ok)' "$out/$p/output.txt" || echo "not ok $p.ran no output, see $out/$p.log" ;;
    esac
  fi
  # A trace probe is judged by the lines that differ; the beeps by a recording of the speakers, which needs them kept.
  case $p in pa_more | alsa_trace | alsa_rest | pa_exit)
    [ "$side" != both ] || python3 "$here/diff_trace.py" "$out/linux/$p.out" "$out/$p/output.txt" ;;
  esac
done
