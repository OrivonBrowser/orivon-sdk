#!/bin/bash
# resume.sh: a set's list from before it, in a work folder that already holds some of the set. It runs the two
# functions of libs/pack/build.sh on a prefix of its own.
set -eu
here=$(cd "$(dirname "$0")" && pwd); ui=$(cd "$here/../../../.." && pwd)
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT; mkdir -p "$W/lists" "$W/deps/fork" "$W/out"; out=$W/out
eval "$(sed -n -e '/^snap () /p' -e '/^first () /,/^}/p' "$ui/libs/pack/build.sh")"
bad () { echo "not ok $1 $2"; fail=1; }
fail=0
echo base > "$W/deps/fork/base-file"
first fork before-set set
echo own > "$W/deps/fork/own-file"   # a run that stopped here
first fork before-set set
grep -q own-file "$W/lists/before-set" && bad resume.stopped "the second run counted the set's own file as there before it" || echo "ok resume.stopped"
tar -C "$W/deps/fork" -cJf "$out/orivon-linux-libs-set-fork.tar.xz" ./own-file   # packed
echo later > "$W/deps/fork/later-file"   # another set built since
first fork before-set set
if grep -q later-file "$W/lists/before-set" && ! grep -q own-file "$W/lists/before-set"; then echo "ok resume.packed"
else bad resume.packed "a set built again would hold a later set's file, or lack its own"; fi
exit $fail
