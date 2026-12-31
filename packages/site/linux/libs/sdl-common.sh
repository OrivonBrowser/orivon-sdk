# Sourced by the SDL recipes. W is the work folder: the C library's repository in $W/b (BLIB), the libraries installed in
# $W/deps/<KIND> (fork or eh). Steps: fetch linux wasm test-linux test-host.
: "${W:?W is the work folder}"
BLIB=${BLIB:-$W/b}; KIND=${KIND:-fork}
UILIBS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PROG_OUT=${SDL_OUT:-$W/build/sdl}/$KIND; JOBS=${JOBS:-2}
DEPS=${DEPS_DIR:-$W/deps/$KIND}; LDEPS=${LDEPS:-$W/deps/sdl-linux}; STANDIN=${STANDIN:-$W/deps-standin/$KIND}
mkdir -p "$PROG_OUT" "$DEPS"
[ -L "$PROG_OUT/deps" ] || { rm -rf "$PROG_OUT/deps"; ln -s "$DEPS" "$PROG_OUT/deps"; }
. "$BLIB/libc/orivon/programs/lang-glib/common.sh"
. "$(dirname "${BASH_SOURCE[0]}")/source.sh"
. "$UILIBS/sdl-configured.sh"
# What the sandbox builds with: our library's compiler for KIND, and the libraries of $DEPS (and, while a neighbour's library is
# not built, of the stand-ins).
wasm_setup () {
  [ "$(id -u)" != 0 ] || chown -R orv "$DEPS"
  wasm_env_file
  { [ "$KIND" != eh ] || echo 'export WASIXCC_WASM_EXCEPTIONS=yes'
    # The C library's own libraries (libffi, which libwayland asks for): without them cmake leaves Wayland out and says nothing.
    # The library keeps its protocol tables to itself: scanner/wayland-scanner says why.
    echo "export ORIVON_LIB=$(basename "$0" .sh) PATH=\"$UILIBS/scanner:\$PATH\""
    echo "export PKG_CONFIG_LIBDIR='$DEPS/lib/pkgconfig:$STANDIN/lib/pkgconfig:$ROOT/build/sysroots/sysroot$([ "$KIND" != eh ] || echo -exnref-eh)/lib/wasm32-wasi/pkgconfig'"; } >> "$OUT/wasm-env.sh"
}
# build_tree <name> <folder of $OUT/src>: a fresh copy under $OUT/<name>, owned by the sandbox user.
build_tree () { rm -rf "$OUT/$1"; mkdir -p "$OUT/$1"; cp -a "$OUT/src/$2" "$OUT/$1/src"; own "$OUT/$1"; }
# cmake_wasm <name> <option>...: configured and built in the sandbox from $OUT/<name>/src, then installed into $DEPS.
# SDL_MUST names what the configured SDL has to hold (sdl-configured.sh).
cmake_wasm () {
  local dir=$OUT/$1; shift; wasm_setup
  # Libraries that are only handed on leave their test and sample programs out: each is a link a fork build rewrites.
  [ -z "${ORIVON_NO_TESTS:-}" ] || set -- "$@" -DSDL_TESTS=OFF -DSDL_EXAMPLES=OFF -DSDL2IMAGE_SAMPLES=OFF -DSDL2TTF_SAMPLES=OFF -DSDL2MIXER_SAMPLES=OFF
  in_wasm "$dir" "cmake -G Ninja -S src -B build -DCMAKE_TOOLCHAIN_FILE=$BLIB/libc/orivon/programs/serve/wasix.cmake \
      -DCMAKE_BUILD_TYPE=Release -DCMAKE_SKIP_RPATH=ON -DCMAKE_INSTALL_PREFIX='$DEPS' -DCMAKE_PREFIX_PATH='$DEPS;$STANDIN' \
      -DCMAKE_FIND_ROOT_PATH='$DEPS;$STANDIN' -DCMAKE_FIND_ROOT_PATH_MODE_PROGRAM=NEVER -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=BOTH \
      -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=BOTH -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=BOTH $(quoted "$@") > configure.log 2>&1" ||
    { first_errors "$dir/configure.log"; return 1; }
  # shellcheck disable=SC2086
  [ -z "${SDL_MUST:-}" ] || sdl_configured "$dir" $SDL_MUST || return 1
  in_wasm "$dir" "
    WASIXCC_RUN_WASM_OPT=$([ "$KIND" = fork ] && echo yes || echo no) ninja -C build -k 0 -j$JOBS > make.log 2>&1 && cmake --install build > install.log 2>&1" ||
    first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"
}
# cmake_linux <name> <option>...: the same source for this machine, under $OUT/<name>.
cmake_linux () {
  local dir=$OUT/$1; shift; mkdir -p "$LDEPS"; own "$LDEPS"
  sandbox "$dir" sh -c "cmake -G Ninja -S src -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX='$LDEPS' -DCMAKE_PREFIX_PATH='$LDEPS' $(quoted "$@") > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1 && cmake --install build > install.log 2>&1" ||
    first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"
}
quoted () { local a; for a; do printf "'%s' " "$a"; done; }
# wrap_tests <folder>: ctest starts a program itself, so each wasm one is moved aside and a script that runs it put in its place.
wrap_tests () {
  local f
  for f in $(find "$1" -maxdepth 1 -type f -executable); do
    case $f in *.wasm | */childprocess) continue ;; esac   # childprocess: a test starts it itself, inside the host
    case $(head -c4 "$f" | od -An -tx1) in ' 00 61 73 6d') mv "$f" "$f.wasm"; printf '#!/bin/sh\nexec "%s/hostrun" "$0.wasm" "$@"\n' "$HERE" > "$f"; chmod +x "$f" ;; esac
  done
  own "$1"
}
# What the static libpulse of pulse.sh stands on and its pkg-config files do not say.
PULSE_LIBS=; [ ! -f "$DEPS/lib/libpulse.a" ] || PULSE_LIBS="-lsndfile -lm"
# SDL leaves sound out and says so in configure.log alone: every program linked with it is then silent.
sound_or_say () { [ -n "$PULSE_LIBS" ] || echo "SDL is built without sound, for there is no $DEPS/lib/libpulse.a: run libs/pulse.sh wasm first" >&2; }
# alias_static <name> <prefix>: a static-only SDL_image, mixer, net or ttf installs only <name>::<name>-static, and programs name
# <name>::<name>, as they do with a distribution's package.
alias_static () {
  local config; config=$(find "$2/lib/cmake" -iname "$1*Config.cmake" | head -1); [ -n "$config" ] || return 1
  grep -q 'orivon: plain name' "$config" || printf '\n# orivon: plain name\nif(NOT TARGET %s::%s)\n  add_library(%s::%s INTERFACE IMPORTED)\n  set_target_properties(%s::%s PROPERTIES INTERFACE_LINK_LIBRARIES %s::%s-static)\nendif()\n' "$1" "$1" "$1" "$1" "$1" "$1" "$1" "$1" >> "$config"
}
# patched <name> <tree>: the patches of libs/patches/<name>, for the sandbox build alone.
patched () { local p; for p in "$UILIBS/patches/$1"/*.patch; do [ -f "$p" ] || continue; patch -s -p1 -d "$2" < "$p" || return 1; done; }
