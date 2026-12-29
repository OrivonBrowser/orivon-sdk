#!/bin/bash
# gtk-tab-drag.sh: on Linux, under Weston (desktop shell) on Xvfb: Mousepad with three tabs, stopped, a tab pressed, moved
# out of the window and released, continued. It ends with "GDK_IS_WAYLAND_WINDOW" and EINVAL: GTK 3 itself, so the same end
# of the program in a tab of Orivon (random-steps.py 7) is not a fault of the display. Needs xdotool, ImageMagick, PIL.
set -u
t=$(mktemp -d); export XDG_RUNTIME_DIR=$t DISPLAY=:97 HOME=$t NO_AT_BRIDGE=1
Xvfb :97 -screen 0 1400x900x24 >/dev/null 2>&1 & X=$!; sleep 1
weston --backend=x11 --shell=desktop --width=800 --height=600 --socket=wl-drag --no-config >"$t/weston.log" 2>&1 & W=$!; sleep 3
WAYLAND_DISPLAY=wl-drag GDK_BACKEND=wayland dbus-run-session -- timeout 40 mousepad >"$t/prog.log" 2>&1 & P=$!; sleep 6
xdotool mousemove 400 300 click 1; sleep 1; xdotool key ctrl+n; sleep 1; xdotool key ctrl+n; sleep 3
import -window root "$t/tabs.png"
# The blue line under the active tab says where the tab is.
read -r x y < <(python3 -c "
from PIL import Image
i=Image.open('$t/tabs.png').convert('RGB'); p=i.load()
pts=[(a,b) for b in range(i.height) for a in range(i.width) if p[a,b]==(53,132,228)]
row=max(set(b for _,b in pts), key=lambda r: sum(1 for _,b in pts if b==r)); xs=[a for a,b in pts if b==row]
print((min(xs)+max(xs))//2, row-14)")
m=$(pgrep -x mousepad | head -1); xdotool mousemove "$x" "$y"; sleep 1
kill -STOP "$m"; xdotool mousedown 1; sleep 0.3; xdotool mousemove 5 595; sleep 0.3; xdotool mouseup 1; sleep 0.5; kill -CONT "$m"; sleep 4
grep -E 'CRITICAL|dispatching' "$t/prog.log"
kill $P $W $X 2>/dev/null; wait 2>/dev/null
