#!/bin/sh
# build-apps.sh <out> <source folder of Ubuntu's x11-apps or x11-utils> <program>... : each built from unmodified source with
# the kit, as docs/site-linux.md says. One line a program: `ok build-<name>` or `not ok build-<name> <why>`.
set -u
out=${1:?out}; src=${2:?source}; shift 2; mkdir -p "$out"
export ORIVON_BUILD=fork
here=$(cd "$(dirname "$0")" && pwd); sdk=$here/../../../../../sdk/bin/orivon-sdk.js
eval "$(node "$sdk" linux env)"
for app; do
  dir=$out/work/$app; rm -rf "$dir"; mkdir -p "$out/work"; cp -a "$src/$app" "$dir"
  if (cd "$dir" && orivon-configure ./configure --prefix=/usr --sysconfdir=/etc PKG_CONFIG='orivon-pkg-config --static' --with-appdefaultdir=/usr/share/X11/app-defaults CC_FOR_BUILD=cc > configure.log 2>&1 && make -j2 > make.log 2>&1); then
    bin=$(find "$dir" -maxdepth 2 -type f -perm -u+x -name "$app" | head -1)
    if [ -n "$bin" ] && [ "$(head -c4 "$bin" | od -An -tx1 | tr -d ' ')" = 0061736d ]; then cp "$bin" "$out/$app.wasm"; echo "ok build-$app"
    else echo "not ok build-$app no WebAssembly program came out"; fi
  else echo "not ok build-$app $(grep -hE 'error:|configure: error|undefined' "$dir/make.log" "$dir/configure.log" 2> /dev/null | head -2 | tr '\n' ' ' | cut -c1-250)"; fi
done
