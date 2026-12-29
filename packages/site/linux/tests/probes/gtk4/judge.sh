#!/bin/bash
# judge.sh <out.png> <actions file> <command>...  : the command on a headless Weston (in Xvfb) with a pointer and keyboard,
# actions are shell lines using xdotool (DISPLAY set) and `shot <png>`. Output of the program goes to stdout.
out=$1 act=$2; shift 2
export XDG_RUNTIME_DIR=$(mktemp -d); mkfifo $XDG_RUNTIME_DIR/d
W=${JW:-1280} H=${JH:-800}
timeout -k 5 ${LIMIT:-90} Xvfb -displayfd 3 -screen 0 ${W}x$((H+40))x24 -nolisten tcp 3>$XDG_RUNTIME_DIR/d >/dev/null 2>&1 & x=$!
read -r n < $XDG_RUNTIME_DIR/d
DISPLAY=:$n timeout -k 5 ${LIMIT:-90} weston --backend=x11 --renderer=${RENDERER:-pixman} --width=$W --height=$H --socket=judge --idle-time=0 --debug --shell=desktop >$XDG_RUNTIME_DIR/w.log 2>&1 & s=$!
for i in $(seq 100); do [ -S $XDG_RUNTIME_DIR/judge ] && break; sleep 0.1; done
export LD_LIBRARY_PATH=/tmp/gtk4/native/prefix/lib/x86_64-linux-gnu XDG_DATA_DIRS=/tmp/gtk4/native/prefix/share:/usr/share
shot () { d=$(mktemp -d); (cd $d && WAYLAND_DISPLAY=judge timeout 10 weston-screenshooter >/dev/null 2>&1) ; mv $d/*.png $1 2>/dev/null; rm -rf $d; }
WAYLAND_DISPLAY=judge GDK_BACKEND=wayland env -u DISPLAY "$@" 2>&1 & c=$!
sleep ${START:-4}
export DISPLAY=:$n
export N; . $act
shot $out
kill $c $s $x 2>/dev/null; wait $c $s $x 2>/dev/null; rm -rf $XDG_RUNTIME_DIR
