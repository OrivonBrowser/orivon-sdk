#!/bin/bash
# sascha-ref.sh <samples...>: each sample built for this computer ($O/sascha-nat) under Weston and lavapipe: a picture, what it
# printed, and the files of the sources it opened ($O/ref/s/<name>.files), which its site is given.
. "$(dirname "$0")/lib.sh"
mkdir -p "$O/ref/s"
for n in "$@"; do
  ( cd "$O/sascha-nat/bin" && "$here/linux.sh" "$O/ref/s" "$n" 6 800 600 strace -f -qq -e trace=openat -o "$O/ref/s/$n.trace" "./$n" -w 800 -h 600 )
  grep -v ENOENT "$O/ref/s/$n.trace" | grep -oE "\"$S/sascha/(assets|shaders)/[^\"]*\"" | tr -d '"' | grep -v '/$' | sort -u > "$O/ref/s/$n.files"; rm -f "$O/ref/s/$n.trace"
  echo "$n code=$(cat "$O/ref/s/$n.code") files=$(wc -l < "$O/ref/s/$n.files") png=$([ -f "$O/ref/s/$n.png" ] && echo y || echo n)"
done
