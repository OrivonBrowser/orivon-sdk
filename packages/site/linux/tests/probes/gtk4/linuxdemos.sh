#!/bin/bash
mkdir -p /tmp/gtk4/w/linux
printf 'sleep 1\nshot /tmp/gtk4/w/linux/$N-a.png\nxdotool mousemove 512 384 click 1; sleep 0.7; xdotool key Tab a; sleep 1.8\n' > /tmp/gtk4/w/linact
for n in $(cat /tmp/gtk4/demonames); do N=$n JW=1024 JH=768 START=2 LIMIT=25 timeout 30 /tmp/gtk4/probes/judge.sh /tmp/gtk4/w/linux/$n-b.png /tmp/gtk4/w/linact /tmp/gtk4/native/prefix/bin/gtk4-demo --run=$n > /tmp/gtk4/w/linux/$n.log 2>&1; done
echo DONE
