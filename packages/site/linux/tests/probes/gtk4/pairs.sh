#!/bin/bash
# pairs.sh out.png names...: tab (a) beside linux (a)
o=$1; shift; args=(); for n in "$@"; do [ -f demos/$n/a.png ] && args+=(-label "$n tab" demos/$n/a.png -label "$n linux" linux/$n-a.png); done
montage "${args[@]}" -tile 4x -geometry 384x288+3+3 -pointsize 14 $o
