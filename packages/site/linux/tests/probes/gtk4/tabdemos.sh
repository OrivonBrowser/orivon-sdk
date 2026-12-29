#!/bin/bash
# runs the demo lists one after another in the tab; one browser a list
run_one=$(cd "$(dirname "$0")/.." && pwd)/run-one.sh
for p in "$@"; do OTIME=1200 bash "$run_one" --many /tmp/gtk4/w/many$p.json > /tmp/gtk4/w/tab$p.out 2>&1; grep -c '"error":null' /tmp/gtk4/w/tab$p.out; done
