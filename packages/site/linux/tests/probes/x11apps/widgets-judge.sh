#!/bin/sh
# widgets-judge.sh <athena|motif> <linux output> <orivon output>: one line a widget class, ok where made as on Linux.
awk -v k="$1" '$1=="w"{ if (FNR==NR) l[$2]=$3 " " $5 " " $6; else o[$2]=$3 " " $5 " " $6 } END { for (c in l) { if (!(c in o)) print "not ok w-" k "-" c " not made"; else if (l[c]==o[c]) print "ok w-" k "-" c; else print "not ok w-" k "-" c " Linux " l[c] " here " o[c] } }' "$2" "$3" | sort -k2
