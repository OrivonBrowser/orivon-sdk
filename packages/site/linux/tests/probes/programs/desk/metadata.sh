#!/bin/bash
# Damaged picture metadata through gexiv2, the recipes' options, built with the released kit (fork) and for this
# machine, run in Orivon and here, compared. Needs ORIVON, ORIVON_LINUX_CACHE, SDK (orivon-sdk.js), cmake, meson, PIL.
# Usage: metadata.sh <work folder>. About six minutes, nearly all of it Exiv2 built twice.
set -eu
here=$(cd "$(dirname "$0")" && pwd); libs=$here/../../../../libs; W=$(mkdir -p "$1" && cd "$1" && pwd); cd "$W"
fetch () { # fetch <recipe> <folder>
  local url sum
  url=$(sed -n 's/^NAME=.* URL=\([^ ]*\).*/\1/p' "$libs/$1.sh"); sum=$(sed -n 's/^SUM=//p' "$libs/$1.sh")
  url=${url//\$V/$(sed -n 's/^NAME=[^ ]* V=\([^ ]*\) .*/\1/p' "$libs/$1.sh")}
  [ -f "$1.tar.gz" ] || curl -sSfL -o "$1.tar.gz" "$url"
  echo "$sum  $1.tar.gz" | sha256sum -c --quiet -
  rm -rf "$2"; mkdir "$2"; tar xf "$1.tar.gz" -C "$2" --strip-components=1
}
opts () { sed -n 's/^OPTS="\(.*\)"$/\1/p' "$libs/$1.sh"; }
build () { # build <suffix> <cmake options>...: Exiv2 and gexiv2 into pre-<suffix>
  local s=$1; shift
  cmake -S exiv2 -B "exiv2-$s" -G Ninja -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX="$W/pre-$s" -DCMAKE_INSTALL_LIBDIR=lib $(opts exiv2) > "cmake-$s.log"
  ninja -C "exiv2-$s" -j2 > "ninja-$s.log"; cmake --install "exiv2-$s" > /dev/null
  meson setup "gexiv2-$s" gexiv2 "$@" --buildtype=release --prefix="$W/pre-$s" --libdir=lib -Ddefault_library=static $(opts gexiv2) > "meson-$s.log"
  ninja -C "gexiv2-$s" -j2 >> "ninja-$s.log"; meson install -C "gexiv2-$s" --no-rebuild > /dev/null
}
fetch exiv2 exiv2; fetch gexiv2 gexiv2
rm -rf files; mkdir files; python3 -I "$here/odd-metadata.py" files
(
  export PKG_CONFIG_PATH="$W/pre-linux/lib/pkgconfig"
  build linux
  gcc -O2 -c "$here/metadata.c" -o metadata-linux.o $(pkg-config --cflags gexiv2)
  g++ metadata-linux.o -o metadata-linux $(pkg-config --static --libs gexiv2)
)
(
  eval "$(ORIVON_BUILD=fork node "$SDK" linux env)"
  export ORIVON_PKG_CONFIG_LIBDIR="$W/pre-wasm/lib/pkgconfig:$ORIVON_PKG_CONFIG_LIBDIR"
  printf "[binaries]\nc = 'orivon-cc'\ncpp = 'orivon-c++'\nar = 'orivon-ar'\npkg-config = 'orivon-pkg-config'\n[host_machine]\nsystem = 'linux'\ncpu_family = 'wasm32'\ncpu = 'wasm32'\nendian = 'little'\n[properties]\nneeds_exe_wrapper = true\n" > cross.ini
  build wasm --cross-file cross.ini
  orivon-cc -O2 "$here/metadata.c" -o metadata.wasm $(orivon-pkg-config --static --cflags --libs gexiv2 | tr '\n' ' ') -lc++ -lc++abi
)
./metadata-linux "$W/files" 2> /dev/null | sed "s#$W/files#DIR#" > linux.txt
echo '[]' > steps.json
bash "$here/../../run-one.sh" "$W/metadata.wasm" /orivon/app --files "$W/files" --script "$W/steps.json" --out "$W/out" > run.log 2>&1
# The number of an errno is the ABI's own: ENOENT is 2 on Linux and 44 here.
grep -E '^(open|tag|save|namespace|child) ' run.log | sed 's#/orivon/app#DIR#; s/errno = 44/errno = 2/' > orivon.txt
if diff linux.txt orivon.txt; then echo "ok metadata $(wc -l < linux.txt) lines as on Linux"; else echo "not ok metadata"; exit 1; fi
