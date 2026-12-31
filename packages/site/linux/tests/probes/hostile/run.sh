#!/bin/bash
# run.sh <built> <out> [limits floods kills never early x11 bombs others]: the probes of this folder in Orivon, with what `build.sh wasm
# <built>` made. Tabs are opened by ../run-one.sh. One `ok` or `not ok` line a check.
set -eu
B=$(cd "${1:?the built programs}" && pwd); mkdir -p "${2:?a folder}"; O=$(cd "$2" && pwd); shift 2; HERE=$(cd "$(dirname "$0")" && pwd)
run_one=$(cd "$(dirname "$0")/.." && pwd)/run-one.sh
steps () { local f=$1; shift; printf '[%s]' "$(IFS=,; echo "$*")" > "$f"; }
want () { printf '{"type":"expect","text":"%s","limit":%s}' "$1" "${2:-90000}"; }
shot='{"type":"shot","name":"after"}'
site () { node "$HERE/mean.mjs" "$B" "$O/$1.list.json" "$O/$1.steps.json" "$O/$1" > "$O/$1.log" 2>&1; }
said () { grep -a -q -- "$2" "$O/$1/output.txt" 2> /dev/null && echo "ok $3 $4" || echo "not ok $3 $4 (see $O/$1/output.txt)"; }
beside='{"file":"beside.wasm","args":["shm"]}'
for part in ${@:-limits floods kills never early x11 bombs others}; do
  case $part in
    limits)
      list=
      for n in wl:H002 bus:H037 snd:H038 mem:H013 gl:H009 vk:H040; do
        steps "$O/limit-${n%:*}.json" "$(want "${n#*:} " 180000)"
        list="$list${list:+,}{\"program\":\"$B/limit-${n%:*}.wasm\",\"script\":\"$O/limit-${n%:*}.json\",\"size\":\"600x400\",\"out\":\"$O/limit-${n%:*}\"}"
      done
      echo "[$list]" > "$O/limits.json"; bash "$run_one" --many "$O/limits.json" > "$O/limits.log" 2>&1 || true
      cat "$O"/limit-*/output.txt | grep -E '^(not )?ok ' ;;
    floods)
      echo "[$beside,{\"file\":\"beside.wasm\",\"args\":[\"gl\"],\"after\":1000},{\"file\":\"beside.wasm\",\"args\":[\"gtk\"],\"after\":1000},{\"file\":\"flood-wl.wasm\",\"args\":[\"1\",\"600\"],\"after\":3000},{\"file\":\"flood-gpu.wasm\",\"args\":[\"1\",\"40\"]},{\"file\":\"flood-gpu.wasm\",\"args\":[\"1\",\"30\",\"vk\"]},{\"file\":\"flood-snd.wasm\",\"args\":[\"1\",\"600\"]},{\"file\":\"flood-bus.wasm\",\"args\":[\"1\",\"600\"]}]" > "$O/floods.list.json"
      steps "$O/floods.steps.json" "$(want 'flood wl:' 300000)" "$(want 'flood gl:' 300000)" "$(want 'flood vk:' 300000)" "$(want 'flood snd:' 300000)" "$(want 'flood bus:' 300000)" '{"type":"sleep","ms":3000}' "$shot" '{"type":"click","x":450,"y":350}' '{"type":"key","key":"a"}' '{"type":"sleep","ms":2500}'
      site floods || true
      for id in wl:H018 gl:H019 vk:H020 snd:H021 bus:H022; do said floods "flood ${id%:*}: seeds" "${id#*:}" "the flood ran to its end"; done
      said floods 'key shm 30\|key gl 30\|text gtk a' H018 'the program beside still takes keys' ;;
    kills)
      echo "[$beside,{\"file\":\"beside.wasm\",\"args\":[\"gtk\"],\"after\":1000},{\"file\":\"victim.wasm\",\"times\":200,\"within\":2500,\"after\":3000},{\"file\":\"victim.wasm\",\"say\":\"final\",\"after\":3000}]" > "$O/kills.list.json"
      steps "$O/kills.steps.json" "$(want 'killing done' 600000)" '{"type":"sleep","ms":10000}' '{"type":"sleep","ms":10000}' "$shot"
      TIMEOUT=850 OTIME=900 site kills || true
      said kills 'final victim whole' H030 'a new program stands whole after 200 kills' ;;
    never)
      echo '[{"file":"never.wasm"}]' > "$O/never.list.json"
      steps "$O/never.steps.json" '{"type":"sleep","ms":6000}' '{"type":"click","x":450,"y":400}' '{"type":"key","key":"a"}' "$(want 'never: key 30' 20000)" '{"type":"sleep","ms":2000}' '{"type":"copy"}' '{"type":"sleep","ms":10000}' '{"type":"sleep","ms":3000}' '{"type":"copy"}' '{"type":"key","key":"b"}' "$(want 'never: key 48' 20000)" "$shot"
      site never || true
      said never 'never: key 48' H034 'a clipboard never written holds nothing' ;;
    early)
      echo '[{"file":"never.wasm"}]' > "$O/early.list.json"
      steps "$O/early.steps.json" "$(want 'early: refused' 60000)"
      CLOSE_EARLY=1 site early || true
      said early 'early: refused' H033 'a display closed while it starts starts no program' ;;
    x11)
      steps "$O/xmean.json" "$(want 'xmean: done')" '{"type":"sleep","ms":1500}' '{"type":"click","x":200,"y":150}' '{"type":"key","key":"a"}' "$(want 'xmean: key' 15000)"
      bash "$run_one" "$B/xmean.wasm" 1500 --script "$O/xmean.json" --size 800x600 --out "$O/xmean" > "$O/xmean.log" 2>&1 || true
      said xmean 'xmean: key' H024 'the X server survives a program that tells its window manager nonsense'
      steps "$O/xwrap.json" "$(want H036 60000)"
      bash "$run_one" "$B/xwrap.wasm" --script "$O/xwrap.json" --size 800x600 --out "$O/xwrap" > "$O/xwrap.log" 2>&1 || true
      grep -E '^(not )?ok H036' "$O/xwrap/output.txt" || echo 'not ok H036 the X server ended' ;;
    bombs)
      for b in fork:'after all ended, one more is made' threads:'bomb threads: made'; do
        n=${b%%:*}; steps "$O/bomb-$n.json" "$(want "${b#*:}" 90000)"
        bash "$run_one" "$B/bomb.wasm" "$n" 1000 --script "$O/bomb-$n.json" --size 600x400 --out "$O/bomb-$n" > "$O/bomb-$n.log" 2>&1 || true
      done
      said bomb-fork 'after all ended, one more is made' H031 'forks are refused, and one more is made once all ended'
      said bomb-threads 'bomb threads: made' H032 'threads are refused at the limit' ;;
    others)
      # What one program can do to another: name its objects, not answer, not read, and be there when the person is not.
      echo "[$beside,{\"file\":\"mute.wasm\",\"after\":2000},{\"file\":\"aim.wasm\",\"after\":8000}]" > "$O/others.list.json"
      steps "$O/others.steps.json" "$(want 'mute: silent')" "$(want ' H041 ' 200000)" '{"type":"click","x":300,"y":240}' '{"type":"key","key":"b"}' '{"type":"sleep","ms":6000}' "$shot" '{"type":"click","x":860,"y":600}' '{"type":"key","key":"a"}' '{"type":"sleep","ms":1500}' '{"type":"shot","name":"back"}'
      site others || true
      grep -E '^(not )?ok H0' "$O/others/output.txt" || true
      said others 'key shm 30' H035 'the program beside a silent one takes keys'
      steps "$O/deaf.json" "$(want 'join the bus again' 120000)"
      bash "$run_one" "$B/deaf.wasm" --script "$O/deaf.json" --size 400x300 --out "$O/deaf" > "$O/deaf.log" 2>&1 || true
      grep -E '^(not )?ok H0|^deaf' "$O/deaf/output.txt" || echo 'not ok H048 it did not run'
      bash "$run_one" "$HERE/away.mjs" "$B/away.wasm" "$O/away" 2> "$O/away.log" || echo 'not ok H044 the run failed' ;;
    *) echo "no such part: $part" >&2; exit 64 ;;
  esac
done
