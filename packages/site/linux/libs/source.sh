# Sourced by common.sh: the sources the recipes fetch, and what a failed step says. Needs LIBS and WORK.

# get <url> <sha256> [name]: fetched into the shared cache, checked; ARCHIVE names it.
get () {
  local file=$WORK/dl/${3:-${1##*/}}
  [ -f "$file" ] || { curl -sSfL --connect-timeout 20 --max-time 900 --retry 3 -o "$file.part.$BASHPID" "$1" && mv "$file.part.$BASHPID" "$file"; } || return 1
  echo "$2  $file" | sha256sum -c --status - || { echo "$file: the archive is not the pinned one" >&2; return 1; }
  ARCHIVE=$file
}
# source_tree <dir>: the recipe's archive (URL, SUM) unpacked into <dir>, stripping its top folder, with libs/patches applied.
# Both kinds unpack into the same folder, and may be built at the same time: one does it while the other waits.
source_tree () {
  [ -f "$1/.unpacked" ] && return 0
  get "$URL" "$SUM" "${FILE:-}" || return 1
  mkdir -p "$(dirname "$1")"
  ( flock 9 || exit 1
    [ -f "$1/.unpacked" ] && exit 0
    rm -rf "$1"; mkdir -p "$1"; tar xf "$ARCHIVE" --strip-components=1 -C "$1" || exit 1
    for p in "$LIBS/patches/$NAME"/*.patch; do [ -f "$p" ] || continue; patch -s -p1 -d "$1" < "$p" || exit 1; done
    touch "$1/.unpacked" ) 9> "$1.lock"
}
# first_errors <log>...: meson writes its own as "ERROR:"; where no line looks like an error, the ends of the logs say something.
first_errors () {
  grep -h -m12 -E 'error:|ERROR:|undefined symbol|\*\*\*|^configure: error' "$@" 2> /dev/null | cut -c1-220 | grep . && return 1
  local log; for log; do [ -s "$log" ] && { echo "== $log ends:"; tail -n 8 "$log" | cut -c1-220; }; done
  return 1
}
# The toolchain's clang is a script that finds the compiler it stands in front of in ../mended beside itself, and the C
# library's recipes run it through a folder of links to the toolchain's bin: the link to mended is added after theirs.
if [ "$(type -t wasm_env_file)" = function ]; then
  eval "linked_$(declare -f wasm_env_file)"
  wasm_env_file () {
    linked_wasm_env_file
    # With exceptions the toolchain gives C++ tail calls, and this clang also makes one where a struct is handed on by value: the
    # callee then reads it from the frame that is gone. Coroutines keep theirs, which are asked for by name.
    echo "export CCC_OVERRIDE_OPTIONS='# +-fno-optimize-sibling-calls'" >> "$OUT/wasm-env.sh"
    local beside; beside=$(dirname "$(readlink -f "$OUT/llvm/bin/clang")")/../mended
    [ ! -d "$beside" ] || ln -sfn "$(readlink -f "$beside")" "$OUT/llvm/mended"
  }
fi
