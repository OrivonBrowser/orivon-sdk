#!/bin/bash
# tabcompare.sh <renderer>...: compare-all in the tab, restarted after the case that ended it, until CMPDONE
run_one=$(cd "$(dirname "$0")/.." && pwd)/run-one.sh
cd /tmp/gtk4/w/cmp
python3 -I -c 'import json;json.dump([{"type":"sleep","ms":10000}]*23,open("long.json","w"))'
for r in "$@"; do
  skip=0
  for go in 1 2 3 4 5 6 7 8 9 10; do
    python3 -I -c 'import json,sys;json.dump({sys.argv[1]:["compare","list-%s.txt"%sys.argv[1],sys.argv[2],"ENV:GSK_RENDERER="+sys.argv[1],"ENV:TEST_FONT_DIR=/orivon/app/fonts","ENV:GTK_A11Y=test"]},open("one-%s.json"%sys.argv[1],"w"))' $r $skip
    node /tmp/gtk4/probes/mksites.mjs compare.wasm files /tmp/gtk4/w/cmp/s-$r one-$r.json > mk-$r.log 2>&1
    chmod -R a+rwX /tmp/gtk4/w/cmp
    OTIME=300 bash "$run_one" --project /tmp/gtk4/w/cmp/s-$r/$r --out /tmp/gtk4/w/cmp/$r-$go --timeout 270 --script /tmp/gtk4/w/cmp/long.json > run-$r-$go.log 2>&1
    o=$r-$go/output.txt
    grep -a '^CMP ' $o >> results-$r.txt 2>/dev/null
    grep -aq '^CMPDONE' $o && break
    last=$(grep -a '^not ok\|^ok' $o | tail -1 | grep -o '/cmp/[0-9]*' | cut -d/ -f3)
    began=$(grep -a '^# Start of [0-9]* tests' $o | wc -l)
    n=$(grep -ac '^CMP ' $o)
    [ "$n" -gt 0 ] || [ -n "$last" ] || break
    skip=$(( skip + n + 1 ))
    echo "$r restart $go skip $skip: $(grep -a '^BEGIN' $o | tail -1)" >> restarts.txt
  done
  echo "$r finished" >> restarts.txt
done
