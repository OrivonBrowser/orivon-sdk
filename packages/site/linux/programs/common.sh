# Sourced by the recipes of this folder: a program as its project released it, built for this machine (the judge) and with the C
# library. Steps: linux wasm data test-linux (the picture on this machine). `data` writes $DIST/share; `wasm` writes $DIST/app.wasm.
: "${W:?W is the work folder}"
export SDL_OUT=${SDL_OUT:-$W/build/programs}
PROGRAMS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
. "${PROGRAMS%/*}/libs/sdl-common.sh"
DIST=${DIST_DIR:-$W/dist}/${PROGRAM:?PROGRAM names the program}
LINUX_PICTURE=${LINUX_PICTURE:-$OUT/pictures}
# The C library's own libraries (libffi, which libwayland asks for) are found beside the built ones; without them SDL's cmake
# leaves Wayland out and says nothing.
eval "c_$(declare -f wasm_setup)"
wasm_setup () {
  c_wasm_setup
  local root=$([ "$KIND" = eh ] && echo sysroot-exnref-eh || echo sysroot)
  echo "export PKG_CONFIG_LIBDIR=\"\$PKG_CONFIG_LIBDIR:$ROOT/build/sysroots/$root/lib/wasm32-wasi/pkgconfig\"" >> "$OUT/wasm-env.sh"
}

# deb_file <url> <sha256>: the archive of Ubuntu's data package, unpacked into a folder of its own under $OUT/data, once.
deb_file () {
  local file=$OUT/dl/${1##*/} to
  to=$OUT/data/${1##*/}; to=${to%.deb}
  [ -f "$file" ] || { curl -sSfL --connect-timeout 20 --max-time 1800 -o "$file.part" "$1" && mv "$file.part" "$file"; } || return 1
  echo "$2  $file" | sha256sum -c --status - || { echo "$file: not the pinned one" >&2; return 1; }
  [ -d "$to" ] || { mkdir -p "$to.part" && dpkg-deb -x "$file" "$to.part" && mv "$to.part" "$to"; }
  DATA_TREE=$to
}
# The steps of a recipe: fetch linux wasm data test-linux test-host, in the order given.
steps () {
  local step status=0
  for step in "${@:?fetch|linux|wasm|data|test-linux|test-host}"; do
    case $step in
      fetch) fetched || return 1 ;;
      linux | wasm | data) "$step" || return 1 ;;
      test-linux) (set +e; test_linux) || status=$? ;;
      test-host) (set +e; test_host) || status=$? ;;
      *) echo "unknown step $step" >&2; return 64 ;;
    esac
  done
  return $status
}
# put <program.wasm>: what a page serves, made small (scripts/small.mjs); the file given keeps its names and debug information.
put () { mkdir -p "$DIST" && cp "$1" "$OUT/app.wasm" && node "$PROGRAMS/../scripts/small.mjs" "$OUT/app.wasm" "$DIST"; }

# picture <seconds> <folder to run in> <command line>: the judge. The program runs on this machine under a headless Weston; its
# picture, what it printed and what it asked of the display are kept in $LINUX_PICTURE.
picture () {
  local seconds=$1 dir=$2; shift 2
  mkdir -p "$dir" "$LINUX_PICTURE"; own "$dir" "$LINUX_PICTURE"
  sandbox "$dir" bash "$PROGRAMS/picture.sh" "$LINUX_PICTURE" "$PROGRAM" "$seconds" "$*"
}
