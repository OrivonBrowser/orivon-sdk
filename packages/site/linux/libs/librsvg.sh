#!/bin/bash
# librsvg 2.58.5, its C library (librsvg-2.a, headers and pkg-config file), built with the WASIX Rust compiler. The libc crate is
# the WASIX fork, which is the one change to the source. Its gdk-pixbuf loader is libpixbufloader-svg.a, which a program that holds
# SVG links (pixbufloader-svg.pc). A program of our own renders a drawing on both and must print the same.
NAME=librsvg V=2.58.5 URL=https://codeload.github.com/GNOME/librsvg/tar.gz/refs/tags/2.58.5 FILE=librsvg-2.58.5.tar.gz
SUM=70ab41667c81e9cc708f6d3869b2ede8733ba69f6347b668cfaacfdcab7494c5
. "$(dirname "$0")/common.sh"
TC=$WORK/rust CARGO=$WORK/rustbin/cargo HOMES=$WORK/cargo-home
TAG=v2026-09-18.1%2Brust-1.97 TCSUM=b57356d9592fdf6aa7c3b65f83ad7b6c9879a99263b6337f04ee652c704cacd9
# The compiler, and this machine's cargo copied where the sandbox's user can run it; the crates are fetched here, where no code of
# theirs runs.
fetch_step () {
  if [ ! -x "$TC/bin/rustc" ]; then
    get "https://github.com/wasix-org/rust/releases/download/$TAG/rust-toolchain-x86_64-unknown-linux-gnu.tar.gz" $TCSUM wasix-rust.tar.gz || return 1
    mkdir -p "$TC" && tar xzf "$ARCHIVE" -C "$TC" && chmod -R +x "$TC"/bin "$TC"/lib/rustlib/x86_64-unknown-linux-gnu/bin
  fi
  mkdir -p "$WORK/rustbin" "$HOMES"; [ -x "$CARGO" ] || cp "$(rustc --print sysroot)/bin/cargo" "$CARGO" || return 1
  source_tree "$(tree_of)" || return 1
  # libs/patches/librsvg names the WASIX fork of libc at one commit, in Cargo.toml and in the lock.
  (cd "$(tree_of)" && CARGO_HOME=$HOMES "$CARGO" fetch --locked --target wasm32-wasip1 && CARGO_HOME=$HOMES "$CARGO" fetch --locked --target x86_64-unknown-linux-gnu) && wide_time
}
# glib-sys declares g_date_set_time_t with a long, which is 32 bits here, where time_t is 64: every link with GLib warned, and
# a call would have trapped. Its one caller converts to whatever the declaration says.
wide_time () {
  local file found=
  for file in "$HOMES"/registry/src/*/glib-sys-0.19.0/src/lib.rs; do
    [ -f "$file" ] && sed -i 's/\(fn g_date_set_time_t(date: \*mut GDate, timet: \)c_long)/\1i64)/' "$file" && grep -q 'fn g_date_set_time_t.*timet: i64)' "$file" && found=yes
  done
  [ -n "$found" ] || { echo "librsvg: glib-sys does not declare g_date_set_time_t as the mend expects" >&2; return 1; }
}
pc_file () { # pc_file <prefix line> <file>
  cat > "$2" <<END
prefix=$1
libdir=\${prefix}/lib
includedir=\${prefix}/include

Name: librsvg
Description: SVG rendering
Version: $V
Requires: glib-2.0 gio-2.0 gdk-pixbuf-2.0 cairo cairo-gobject
Requires.private: cairo-png cairo-pdf cairo-ps cairo-svg gobject-2.0 pangocairo libxml-2.0
Libs: -L\${libdir} -lrsvg-2
Libs.private: -lm
Cflags: -I\${includedir}/librsvg-2.0
END
}
headers () { # headers <tree> <prefix>
  local to=$2/include/librsvg-2.0/librsvg; mkdir -p "$to"; cp "$1"/include/librsvg/rsvg.h "$1"/include/librsvg/rsvg-cairo.h "$1"/include/librsvg/rsvg-features.h "$to/"
  sed -e 's/@LIBRSVG_MAJOR_VERSION@/2/g; s/@LIBRSVG_MINOR_VERSION@/58/g; s/@LIBRSVG_MICRO_VERSION@/5/g; s/@PACKAGE_VERSION@/'$V'/g' "$1/include/librsvg/rsvg-version.h.in" > "$to/rsvg-version.h"
}
# cargo_build <dir> <target> <rustflags>: in the sandbox, offline.
cargo_line () { echo "cd src && CARGO_HOME='$HOMES' CARGO_TARGET_DIR='$HOMES/target-rsvg-$KIND' RUSTC='$TC/bin/rustc' RUSTFLAGS='$3' PKG_CONFIG_ALLOW_CROSS=1 CARGO_PROFILE_RELEASE_PANIC=abort RUSTC_BOOTSTRAP=1 '$CARGO' build --offline --release -j$JOBS -p librsvg-c --target $2 > ../make.log 2>&1"; }
linux () {
  need linux glib gdk-pixbuf cairo pango || return 1
  local dir; dir=$(ldir); fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; mkdir -p "$HOMES/target-rsvg-$KIND"; own "$dir" "$HOMES" "$HOMES/target-rsvg-$KIND"
  run_linux "$(cargo_line "$dir" x86_64-unknown-linux-gnu '')" || { grep -m12 -E '^error' "$dir/make.log"; return 1; }
  cp "$HOMES/target-rsvg-$KIND/x86_64-unknown-linux-gnu/release/liblibrsvg_c.a" "$LDEPS/lib/librsvg-2.a"; headers "$dir/src" "$LDEPS"; pc_file "$LDEPS" "$LDEPS/lib/pkgconfig/librsvg-2.0.pc"; built linux
}
wasm () {
  need wasm glib gdk-pixbuf cairo pango libxml2 || return 1
  local dir lib; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; own "$dir" "$HOMES"
  lib=$BW_ROOT/build/sysroots/$([ $KIND = eh ] && echo sysroot-exnref-eh || echo sysroot)/lib/wasm32-wasi
  in_wasm "$dir" "export CC_wasm32_wasmer_wasi=wasixcc AR_wasm32_wasmer_wasi=llvm-ar CRATE_CC_NO_DEFAULTS=1; $(cargo_line "$dir" wasm32-wasmer-wasi "-Clink-self-contained=no -L native=$lib")" || { grep -m12 -E '^error' "$dir/make.log"; return 1; }
  cp "$HOMES/target-rsvg-$KIND/wasm32-wasmer-wasi/release/liblibrsvg_c.a" "$DEPS/lib/librsvg-2.a"; headers "$dir/src" "$DEPS"; pc_file '${pcfiledir}/../..' "$DEPS/lib/pkgconfig/librsvg-2.0.pc"
  # Rust's std is compiled already and names the folder of its own builder, in as many bytes as this.
  LC_ALL=C sed -i 's|/home/runner/\.cargo|/usr/src/rust/cargo|g' "$DEPS/lib/librsvg-2.a" || return 1
  CARGO=$CARGO CARGO_HOME=$HOMES RUSTC=$TC/bin/rustc TARGET=wasm32-wasmer-wasi python3 -I "$LIBS/crate-licences.py" "$dir/src" librsvg-c "$DEPS/share/licenses/librsvg/crates.txt" || return 1
  loader "$dir" && own "$DEPS" && built
}
# The loader as gdk-pixbuf takes a built-in one: the two entry points under its names, pulled in by the flags of the .pc file.
loader () { # loader <wasm tree>
  : > "$1/config.h"
  in_wasm "$1" "wasixcc -O2 -c src/gdk-pixbuf-loader/io-svg.c -I. -DGDK_PIXBUF_ENABLE_BACKEND -Dfill_info=_gdk_pixbuf__svg_fill_info -Dfill_vtable=_gdk_pixbuf__svg_fill_vtable \$(pkg-config --cflags librsvg-2.0) -o io-svg.o && llvm-ar rcs libpixbufloader-svg.a io-svg.o > loader.log 2>&1" || { cat "$1/loader.log"; return 1; }
  cp "$1/libpixbufloader-svg.a" "$DEPS/lib/"
  cat > "$DEPS/lib/pkgconfig/pixbufloader-svg.pc" <<END
prefix=\${pcfiledir}/../..

Name: pixbufloader-svg
Description: gdk-pixbuf's SVG loader, linked in
Version: $V
Requires: librsvg-2.0
Libs: -L\${prefix}/lib -Wl,-u,_gdk_pixbuf__svg_fill_vtable,-u,_gdk_pixbuf__svg_fill_info -lpixbufloader-svg
END
}
test_linux () {
  local dir; dir=$(ldir); cp "$LIBS/tests/rsvg-render.c" "$dir/"; own "$dir"
  run_linux "cc rsvg-render.c \$(pkg-config --static --cflags --libs librsvg-2.0) -o rsvg-render && ./rsvg-render > render.expected && cat render.expected"
}
test_host () {
  test_linux || return 1
  local dir; dir=$(wdir); cp "$LIBS/tests/rsvg-render.c" "$dir/"; own "$dir"; wasm_env_file; host_env "$dir"
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; WASIXCC_RUN_WASM_OPT=yes wasixcc -O1 rsvg-render.c \$(pkg-config --static --cflags --libs librsvg-2.0) -o rsvg-render && '$HERE/hostrun' ./rsvg-render > render.out" &&
    diff "$(ldir)/render.expected" "$dir/render.out" && cat "$dir/render.out" && echo "librsvg render: PASS"
}
run_recipe "$@"
