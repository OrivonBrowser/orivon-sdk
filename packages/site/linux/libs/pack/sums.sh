#!/bin/sh
# sums.sh <prefix>: the list pack.mjs takes as --before: the sum of every file, and of every link's target.
cd "$1" || exit 1
find . -type f -exec sha256sum {} + 
find . -type l -exec sh -c 'for l; do printf "%s  %s\n" "$(printf %s "$(readlink "$l")" | sha256sum | cut -c1-64)" "$l"; done' sh {} +
