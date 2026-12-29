#!/bin/bash
# glib-networking 2.80.0 (LGPL-2.1-or-later), its OpenSSL backend alone, linked into the program: GLib's TLS, which libsoup's
# https stands on. A program takes it with `pkg-config --libs gioopenssl`.
NAME=glib-networking V=2.80.0 URL=http://archive.ubuntu.com/ubuntu/pool/main/g/glib-networking/glib-networking_2.80.0.orig.tar.xz
SUM=d8f4f1aab213179ae3351617b59dab5de6bcc9e785021eee178998ebd4bb3acf
. "$(dirname "$0")/common.sh"
OPTS="-Dgnutls=disabled -Dopenssl=enabled -Dlibproxy=disabled -Dgnome_proxy=disabled -Denvironment_proxy=disabled -Dinstalled_tests=false"
linux () { built linux; }
wasm () {
  need wasm glib openssl-fork || return 1
  local dir; dir=$(wdir); wasm_env_file; fresh_dir "$dir"; cp -a "$(tree_of)" "$dir/src"; cp "$LIBS/tls/register.c" "$dir/"
  cross_file "$dir/cross.ini"; host_env "$dir"
  # The module is never installed as one, so what would list the modules of a folder is not needed.
  sed -i "/^\[binaries\]/a gio-querymodules = '/bin/true'" "$dir/cross.ini"; own "$dir"
  # Upstream makes a module to be loaded; its objects are what is linked in, so no link of its own is asked for.
  in_wasm "$dir" "export HOSTRUN_ROOT='$dir' SHIM='$SHIM'; unset CC CXX AR RANLIB NM CPPFLAGS LDFLAGS; meson setup build src --cross-file cross.ini --buildtype=release $OPTS > configure.log 2>&1 &&
    ninja -C build -t targets all | sed -n 's/: c_COMPILER.*//p' | grep -E '^tls/(base|openssl)/' | xargs ninja -C build -j$JOBS > make.log 2>&1 &&
    wasixcc -O2 \$(pkg-config --cflags gio-2.0) -c register.c -o register.o >> make.log 2>&1 &&
    llvm-ar rcs libgioopenssl.a register.o \$(ninja -C build -t targets all | sed -n 's/: c_COMPILER.*//p' | grep -E '^tls/(base|openssl)/' | sed 's|^|build/|')" ||
    { first_errors "$dir/make.log" "$dir/configure.log"; return 1; }
  mkdir -p "$dir/stage/usr/lib/pkgconfig" && cp "$dir/libgioopenssl.a" "$dir/stage/usr/lib/"
  cat > "$dir/stage/usr/lib/pkgconfig/gioopenssl.pc" <<END
prefix=/usr
libdir=\${prefix}/lib
Name: gioopenssl
Description: GLib TLS over OpenSSL, linked in
Version: $V
Requires: gio-2.0, openssl
Libs: -L\${libdir} -Wl,--wrap=g_tls_backend_get_default -lgioopenssl
END
  install_stage "$dir/stage" && built
}
test_linux () { :; }
# libsoup over this TLS reads from a server whose certificate it is told of, and refuses the same server when it is not.
test_host () {
  need wasm libsoup3 || return 1
  local dir; dir=$(wdir)-test; fresh_dir "$dir"; cp "$LIBS/tls/get.c" "$dir/"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=localhost -addext 'subjectAltName=DNS:localhost' -keyout "$dir/key.pem" -out "$dir/cert.pem" 2> /dev/null || return 1
  wasm_env_file; own "$dir"
  in_wasm "$dir" "WASIXCC_RUN_WASM_OPT=yes wasixcc -O1 get.c -o get.wasm \$(pkg-config --static --cflags --libs libsoup-3.0) > build.log 2>&1" || { first_errors "$dir/build.log"; return 1; }
  local port pid; node "$LIBS/tls/server.mjs" "$dir/key.pem" "$dir/cert.pem" > "$dir/port" & pid=$!
  for _ in $(seq 50); do port=$(cat "$dir/port" 2> /dev/null); [ -n "$port" ] && break; sleep 0.1; done
  local told refused
  told=$(cd "$dir" && ORIVON_CALL_CASTS=1 timeout -k 5 120 node "$SHIM/scripts/wasix-run.mjs" --dir "$dir" --env SSL_CERT_FILE=/cert.pem get.wasm "https://localhost:$port/" 2> /dev/null)
  refused=$(cd "$dir" && ORIVON_CALL_CASTS=1 timeout -k 5 120 node "$SHIM/scripts/wasix-run.mjs" get.wasm "https://localhost:$port/" 2> /dev/null)
  kill "$pid"
  printf '%s\n%s\n' "$told" "$refused"
  grep -q 'status 200, 14 bytes, tls 1' <<< "$told" && grep -q 'Unacceptable TLS certificate' <<< "$refused" && echo "glib-networking: 2 of 2" || { echo "glib-networking: FAILED"; return 1; }
}
run_recipe "$@"
