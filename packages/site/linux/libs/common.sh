# Sourced by the recipes of this folder. A recipe names a pinned release and says how it is built; this file fetches it, builds it
# for this machine (the judge) and with the C library, installs each into a prefix, and runs the library's own tests on both.
#   <name>.sh [fetch] [linux] [wasm] [test-linux] [test-host]        KIND=fork (default) or eh
# Needs the C library's env sourced (BW_ROOT, SHIM, BW_TOOLS) and its sysroots built. ORIVON_DEPS holds <kind>/ and linux/.
# Nothing a source brings runs outside the sandbox of the C library's test.sh.
LIBS=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
KIND=${KIND:-fork}
case $KIND in fork | eh) ;; *) echo "KIND is fork or eh, not $KIND" >&2; exit 64 ;; esac
: "${BW_ROOT:?source the env of the C library first}" "${SHIM:?SHIM names a checkout of orivon-shim}"
WORK=${ORIVON_LIBS_WORK:-${W:?W names a work folder}/build}
ORIVON_DEPS=${ORIVON_DEPS:-$W/deps}
DEPS=$ORIVON_DEPS/$KIND LDEPS=$ORIVON_DEPS/linux
# A library's test programs are linked one by one, which takes far longer than the library. ORIVON_TESTS=no, or a file
# `no-tests` in the work folder, builds it for use alone: a recipe then adds its own options that leave them out.
ORIVON_TESTS=${ORIVON_TESTS:-yes}; [ ! -e "$WORK/no-tests" ] || ORIVON_TESTS=no
PROG_OUT=$WORK/$KIND JOBS=${JOBS:-2}
mkdir -p "$DEPS/.built" "$LDEPS/.built" "$PROG_OUT" "$WORK/dl" "$WORK/linux"
[ -e "$PROG_OUT/deps" ] || ln -s "$DEPS" "$PROG_OUT/deps"
[ -e "$PROG_OUT/dl" ] || ln -s "$WORK/dl" "$PROG_OUT/dl"
. "$BW_ROOT/libc/orivon/programs/lang-glib/common.sh"
[ "$(id -u)" != 0 ] || chown -R orv "$DEPS/" "$LDEPS/" "$WORK/linux"
# The eh build keeps C++ exceptions and needs no asyncify pass; wasm_env_file writes the fork values, which these lines replace.
eval "c_$(declare -f wasm_env_file)"
wasm_env_file () {
  c_wasm_env_file
  cat >> "$OUT/wasm-env.sh" <<END
export WASIXCC_WASM_EXCEPTIONS=$([ $KIND = eh ] && echo yes || echo no)
# A source that stamps __DATE__ into an object (gl4es) stamps the same at every build.
export SOURCE_DATE_EPOCH=1577836800
# The library keeps its protocol tables to itself: scanner/wayland-scanner says why.
export ORIVON_LIB=$NAME
export PATH="$LIBS/scanner:$LDEPS/bin:\$PATH" PKG_CONFIG_PATH_FOR_BUILD="$LDEPS/lib/pkgconfig:$LDEPS/share/pkgconfig"
export PKG_CONFIG_LIBDIR="$DEPS/lib/pkgconfig:$DEPS/share/pkgconfig:$BW_ROOT/build/sysroots/$([ $KIND = eh ] && echo sysroot-exnref-eh || echo sysroot)/lib/wasm32-wasi/pkgconfig"
END
}

# get <url> <sha256> [name]: fetched into the shared cache, checked, unpacked once into $1 (a folder the caller names).
get () {
  local file=$WORK/dl/${3:-${1##*/}}
  [ -f "$file" ] || { curl -sSfL --connect-timeout 20 --max-time 900 --retry 3 -o "$file.part.$$" "$1" && mv "$file.part.$$" "$file"; } || return 1
  echo "$2  $file" | sha256sum -c --status - || { echo "$file: the archive is not the pinned one" >&2; return 1; }
  ARCHIVE=$file
}
# source_tree <dir>: the recipe's archive (URL, SUM) unpacked into <dir>, stripping its top folder, with libs/patches applied.
source_tree () {
  [ -f "$1/.unpacked" ] && return 0
  get "$URL" "$SUM" "${FILE:-}" || return 1
  rm -rf "$1"; mkdir -p "$1"; tar xf "$ARCHIVE" --strip-components=1 -C "$1" || return 1
  local p; for p in "$LIBS/patches/$NAME"/*.patch; do [ -f "$p" ] || continue; patch -s -p1 -d "$1" < "$p" || return 1; done
  touch "$1/.unpacked"
}
SRC_DIR=$WORK/src
# An icon's editor data names a folder of its author's computer, which a program that carries the icon then names too.
without_export_names () { grep -rlZ --include='*.svg' 'inkscape:export-filename' "$1" | xargs -0 -r sed -i 's/ *inkscape:export-filename="[^"]*"//g'; }
tree_of () { echo "$SRC_DIR/$NAME-$V"; }

# need <name>...: builds each library (for this side) that is not yet there. side is wasm or linux.
need () { # need <side> <name>...
  local side=$1 n; shift
  for n in "$@"; do
    local mark=$DEPS/.built/$n; [ "$side" = wasm ] || mark=$LDEPS/.built/$n
    [ -f "$mark" ] || bash "$LIBS/$n.sh" fetch "$side" || { echo "$NAME: needs $n, which did not build" >&2; exit 1; }
  done
}

# A program as a site serves it: without its debugging sections, two thirds of a -g build, and rewritten once for the host
# (orivon-shim, scripts/wasix-runnable.mjs) so that no start in a page does it again.
ship () { # ship <program.wasm>
  llvm-strip --strip-debug "$1" && node "$SHIM/scripts/wasix-runnable.mjs" "$1"
}

# Staged files are moved to $DEPS as root, with .pc files that find their own prefix.
install_stage () { # install_stage <stage folder>
  # Of the programs the libraries bring, a page needs these; the rest would weigh more than every library together. Taken
  # out of the stage, never out of $DEPS, where a program's own recipe (KEEP_PROGRAMS=yes) has put it.
  [ "${KEEP_PROGRAMS:-}" = yes ] || [ ! -d "$1/usr/bin" ] || find "$1/usr/bin" -type f ! -name fc-cache ! -name 'dbus-*' -delete
  [ -d "$1/usr" ] && cp -a "$1/usr/." "$DEPS/"
  [ -d "$1/etc" ] && { mkdir -p "$DEPS/etc"; cp -a "$1/etc/." "$DEPS/etc/"; }
  local pc; for pc in "$DEPS"/lib/pkgconfig/*.pc "$DEPS"/share/pkgconfig/*.pc; do
    [ -f "$pc" ] && sed -i -e 's|^prefix=.*|prefix=${pcfiledir}/../..|' -e 's|=/usr/|=${prefix}/|' -e 's|=/usr$|=${prefix}|' "$pc"
  done
  # CMake's files name what they link by the place it was built in: they find it from where they are.
  find "$DEPS/lib/cmake" -name '*.cmake' -exec sed -i "s|$DEPS/|\${CMAKE_CURRENT_LIST_DIR}/../../../|g" {} + 2> /dev/null
  # A library the build found in the sysroot is named again, so that the archive does not name a path of this machine.
  sed -i 's| [^ ]*/sysroots/[^ ]*/libatomic\.a| -latomic|g' "$DEPS"/lib/pkgconfig/*.pc 2> /dev/null
  find "$DEPS/lib" -name '*.la' -delete 2> /dev/null
  rm -rf "$DEPS"/share/{doc,man,gtk-doc,bash-completion,gdb,gettext,aclocal,installed-tests}
  [ "$(id -u)" != 0 ] || chown -R orv "$DEPS/"
}
built () { local mark=$DEPS/.built/$NAME; [ "${1:-wasm}" = wasm ] || mark=$LDEPS/.built/$NAME; echo "$V" > "$mark"; }

# The roots the guest sees: build trees are $OUT/<name>-wasm, linux ones $WORK/linux/<name>.
wdir () { echo "$OUT/$NAME-wasm"; }
ldir () { echo "$WORK/linux/$NAME"; }
run_linux () { # run_linux <command line>: in the sandbox of the linux build, with what the judge built before
  local dir; dir=$(ldir)
  TEST_ENV="PKG_CONFIG_PATH=$LDEPS/lib/pkgconfig:$LDEPS/share/pkgconfig:$LDEPS/lib/x86_64-linux-gnu/pkgconfig LD_LIBRARY_PATH=$LDEPS/lib XDG_DATA_DIRS=$LDEPS/share:/usr/share PATH=$LDEPS/bin:/usr/local/bin:/usr/bin:/bin ${LINUX_ENV:-}" \
    bash "$ROOT/libc/test.sh" --run "$dir" sh -c "$1"
}
fresh_dir () { rm -rf "$1"; mkdir -p "$1"; }

# meson ------------------------------------------------------------------------------------------------------------------------
meson_fetch () { source_tree "$(tree_of)"; }
meson_linux_build () { # meson_linux_build <option>...
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; own "$dir"
  run_linux "meson setup build src --prefix='$LDEPS' --libdir=lib $* > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1 && meson install -C build --no-rebuild > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  built linux
}
# For libraries that are only handed on (ORIVON_NO_TESTS): a project's own tests are most of what its build links, and a
# fork build rewrites each program. These are the options that leave them out, of those the project has.
without_tests () { # without_tests <source folder>
  [ -n "${ORIVON_NO_TESTS:-}" ] || return 0
  # Read from the options file: `meson introspect` interprets the whole build, and does not end on GTK's.
  python3 -I -c 'import pathlib, re, sys
for name in ("meson.options", "meson_options.txt"):
    at = pathlib.Path(sys.argv[1], name)
    if not at.is_file(): continue
    for one in re.split(r"\boption\s*\(", at.read_text())[1:]:
        found = re.match(r"\s*[\x27\"]([\w-]+)", one)
        kind = re.search(r"type\s*:\s*[\x27\"](\w+)", one)
        if not found or not kind or found[1] not in ("tests", "test", "build-tests", "build-testsuite", "installed_tests", "fuzzing"): continue
        choices = re.search(r"choices\s*:\s*\[([^\]]*)", one)
        v = "false" if kind[1] == "boolean" else "disabled" if kind[1] == "feature" or (choices and "disabled" in choices[1]) else None
        if v: print("-D%s=%s" % (found[1], v), end=" ")
    break' "$1"
}
meson_wasm_build () { # meson_wasm_build <option>...
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; mkdir -p "$dir/build"; cp -a "$(tree_of)" "$dir/src"
  cross_file "$dir/cross.ini"; host_env "$dir"; own "$dir"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS; meson setup build src --cross-file cross.ini --buildtype=release ${MESON_SMALL:-} --prefix=/usr --libdir=lib --sysconfdir=/etc --localstatedir=/var -Ddefault_library=static -Dprefer_static=true $* $(without_tests "$dir/src") > configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=$([ $KIND = fork ] && echo yes || echo no) ninja -C build -k 0 -j$JOBS > make.log 2>&1 && meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}
# A test compiled with the path of its build tree finds it in the guest under the same path.
same_path () { mkdir -p "$1$(dirname "$1")"; [ -e "$1$1" ] || [ -L "$1$1" ] || ln -s "$(echo "$1" | sed 's|/[^/]*$||; s|/[^/]*|../|g; s|/$||')" "$1$1"; own "$1$(dirname "$1")"; }
# A test that starts a program itself, and not through meson's wrapper: the program is moved aside and a script that runs it on
# the host put in its place.
wrap_programs () { # wrap_programs <file>...
  local f; for f; do
    case $f in *.wasm) continue ;; esac
    [ -f "$f" ] && [ "$(head -c4 "$f" | od -An -c | tr -d ' ')" = '\0asm' ] || continue
    mv "$f" "$f.wasm"; printf '#!/bin/sh\nHOSTRUN_ARGV0="$0" exec "%s/hostrun" "$0.wasm" "$@"\n' "$HERE" > "$f"; chmod +x "$f"
  done
}
# meson's own tests. What did not build is left out by name, or meson runs none of them.
meson_tests () { # meson_tests <linux|wasm> [test names]
  local side=$1 dir; shift
  # Every test runs unless a part did not build, which meson would not forgive: then those that did are named.
  if [ "$side" = linux ]; then dir=$(ldir)
    run_linux "meson test -C build --no-rebuild --num-processes $JOBS -t 3 $* > test.log 2>&1"
  else dir=$(wdir); same_path "$dir"; [ $# != 0 ] || ! grep -q '^FAILED:' "$dir/make.log" || set -- $(built_tests "$dir"); host_env "$dir"; wasm_env_file
    in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM' ${PROGRAM_ENV:-}; meson test -C build --no-rebuild --num-processes $JOBS -t 10 $* > test.log 2>&1"
  fi
  grep -A12 '^Ok:' "$dir/test.log"; grep -E ' (FAIL|TIMEOUT|ERROR) ' "$dir/test.log" | sort -u | head -60
}

# cmake ------------------------------------------------------------------------------------------------------------------------
cmake_linux_build () { # cmake_linux_build <option>...
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; own "$dir"
  run_linux "cmake -G Ninja -S src -B build -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX='$LDEPS' -DCMAKE_INSTALL_LIBDIR=lib -DCMAKE_PREFIX_PATH='$LDEPS' -DCMAKE_POSITION_INDEPENDENT_CODE=ON $* > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1 && ninja -C build install > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  built linux
}
cmake_wasm_build () { # cmake_wasm_build <option>...
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; host_env "$dir"; own "$dir"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; cmake -G Ninja -S src -B build -DCMAKE_TOOLCHAIN_FILE=$ROOT/libc/orivon/programs/serve/wasix.cmake -DCMAKE_SKIP_RPATH=ON -DCMAKE_CROSSCOMPILING_EMULATOR='$HERE/hostrun' -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr -DCMAKE_INSTALL_LIBDIR=lib -DCMAKE_PREFIX_PATH='$DEPS' -DCMAKE_FIND_ROOT_PATH='$DEPS' -DCMAKE_FIND_ROOT_PATH_MODE_PROGRAM=NEVER -DCMAKE_FIND_ROOT_PATH_MODE_LIBRARY=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_INCLUDE=ONLY -DCMAKE_FIND_ROOT_PATH_MODE_PACKAGE=ONLY $* > configure.log 2>&1 && WASIXCC_RUN_WASM_OPT=$([ $KIND = fork ] && echo yes || echo no) ninja -C build -j$JOBS > make.log 2>&1 && DESTDIR='$dir/stage' ninja -C build install > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}
ctest_run () { # ctest_run <linux|wasm> [ctest arguments]
  local side=$1 dir; shift
  if [ "$side" = linux ]; then dir=$(ldir); run_linux "ctest --test-dir build -j$JOBS --timeout 600 $* > test.log 2>&1"
  else dir=$(wdir); same_path "$dir"; host_env "$dir"; wasm_env_file; in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; ctest --test-dir build -j$JOBS --timeout 900 $* > test.log 2>&1"; fi
  tail -15 "$dir/test.log"
}

# autotools and hand-written configure scripts ----------------------------------------------------------------------------------
auto_linux_build () { # auto_linux_build <configure argument>...
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  run_linux "./configure --prefix='$LDEPS' --libdir='$LDEPS/lib' --enable-static --disable-shared $* > configure.log 2>&1 && make -j$JOBS > make.log 2>&1 && make install > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  built linux
}
auto_wasm_build () { # auto_wasm_build <configure argument>...
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)/." "$dir/"; own "$dir"
  in_wasm "$dir" "./configure $CROSS --prefix=/usr --libdir=/usr/lib --sysconfdir=/etc --localstatedir=/var --enable-static --disable-shared $* > configure.log 2>&1 && $MAKE_WASM > make.log 2>&1 && make install DESTDIR='$dir/stage' > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}

# The recipe's steps. A recipe overrides fetch, linux, wasm, test_linux, test_host as it needs.
fetch_step () { meson_fetch; }
run_recipe () {
  [ $# != 0 ] || set -- fetch linux wasm test-linux test-host
  local step status=0
  for step in "$@"; do
    case $step in
      fetch) fetch_step || return 1 ;;
      linux) linux || return 1 ;;
      wasm) wasm || return 1 ;;
      test-linux) (set +e; test_linux) || status=$? ;;
      test-host) (set +e; test_host) || status=$? ;;
      *) echo "unknown step $step" >&2; return 64 ;;
    esac
  done
  return $status
}

# The tools a build runs while building are the judge's native ones, never the wasm ones beside the libraries.
eval "c_$(declare -f cross_file)"
cross_file () { # cross_file <file>
  c_cross_file "$1"
  local t; { echo; echo '[binaries]'; for t in glib-mkenums glib-genmarshal glib-compile-resources glib-compile-schemas gdbus-codegen wayland-scanner; do
      # Where the judge's build of the libraries is not there, this machine's own tool.
      local at=$LDEPS/bin/$t; [ -x "$at" ] || at=$(command -v $t) || continue
      [ $t != wayland-scanner ] || at=$LIBS/scanner/wayland-scanner
      echo "$t = '$at'"; done; } >> "$1.bins"
  # A second [binaries] section is an error: the lines are put into the first.
  sed -i "/^\[binaries\]/r /dev/stdin" "$1" < <(sed 1,2d "$1.bins"); rm -f "$1.bins"
}
# Data is the same for every kind: it is built by this machine alone and copied into the kind's prefix.
meson_data_build () { # meson_data_build <option>...
  local dir; dir=$(wdir); fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; own "$dir"
  TEST_ENV="PATH=$LDEPS/bin:/usr/local/bin:/usr/bin:/bin PKG_CONFIG_PATH=$LDEPS/lib/pkgconfig:$LDEPS/share/pkgconfig" bash "$ROOT/libc/test.sh" --run "$dir" sh -c \
    "meson setup build src --prefix=/usr --sysconfdir=/etc $* > configure.log 2>&1 && ninja -C build -j$JOBS > make.log 2>&1 && meson install -C build --no-rebuild --destdir '$dir/stage' > install.log 2>&1" ||
    { first_errors "$dir/make.log" "$dir/configure.log" "$dir/install.log"; return 1; }
  install_stage "$dir/stage" && built
}
