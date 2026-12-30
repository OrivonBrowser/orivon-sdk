#!/bin/sh
# run.sh <out> <built> <linux|orivon> <name>...: one session (<name>.json) of a program in <built>, under Xvfb or in Orivon.
# <built> holds <name>-linux and <name>.wasm (fltk, wheel, the x11 programs); for nano and vttest it holds xterm.wasm and
# files/ (after, nano, vttest built with the kit), linux-files/ (the same for this computer). The tabs are opened by ../../run-one.sh.
set -u
here=$(cd "$(dirname "$0")" && pwd)
out=${1:?out} built=$(cd "${2:?built}" && pwd) side=${3:?linux or orivon}; shift 3; mkdir -p "$out"; out=$(cd "$out" && pwd)
for name; do
  args= files=
  case $name in
    nano) program=xterm files=1 args='-fn 9x15 -geometry 80x24+0+0 -e ./after ./nano notes.txt' ;;
    # The window fills the tab: vttest is told the size it has there (39 lines, 88 columns at 800x600).
    vttest) program=xterm files=1 args='-fn 9x15 -geometry 88x39+0+0 -e ./vttest 39x88.88' ;;
    *) program=$name ;;
  esac
  if [ "$side" = linux ]; then
    # shellcheck disable=SC2086
    if [ -n "$files" ]; then rm -f "$built/linux-files/notes.txt"; (cd "$built/linux-files" && timeout -k 5 90 python3 "$here/xjudge.py" "$here/$name.json" "$out/$name" /usr/bin/xterm $args)
    else timeout -k 5 90 python3 "$here/xjudge.py" "$here/$name.json" "$out/$name" "$built/$name-linux"; fi
  else
    # shellcheck disable=SC2086
    if [ -n "$files" ]; then bash "$here/../../run-one.sh" "$built/$program.wasm" --files "$built/files" --script "$here/$name.json" --size 800x600 --out "$out/$name" -- $args > "$out/$name.log" 2>&1
    else bash "$here/../../run-one.sh" "$built/$program.wasm" --script "$here/$name.json" --size 800x600 --out "$out/$name" > "$out/$name.log" 2>&1; fi
  fi
  echo "ran $name $?"
done
