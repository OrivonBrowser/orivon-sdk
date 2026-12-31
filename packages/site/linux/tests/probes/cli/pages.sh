#!/bin/bash
# What the pages for developers say of the command line, tried: a site's limits, `record`, `native`, `data`, `libs`, a library
# built by hand into the sets' folder, and what a closed program owes. ENV: SDK (orivon-sdk.js), ORIVON_LINUX_CACHE with base
# and gtk3 (fork), CHROMIUM, TMPDIR. One line a check.
set -u
: "${SDK:?the path of orivon-sdk.js}"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
ok () { echo "ok $1"; }; no () { echo "not ok $1 $(tail -c 300 "$work/log" | tr '\n' ' ')"; }
sdk () { timeout -k 5 300 node "$SDK" "$@" > "$work/log" 2>&1; }
project () { # project <name> <linux block>
  mkdir -p "$work/$1/share"; cp "$work/a.wasm" "$work/$1/"; cd "$work/$1" || exit 1
  echo "{\"name\":\"$1\",\"version\":\"1.0.0\"}" > package.json; echo "{\"linux\":$2}" > orivon.json
}
cat > "$work/a.c" <<'END'
#include <stdio.h>
int main(void) { char s[64] = "none"; FILE *f = fopen("/orivon/app/share/a.txt", "r"); if (f) { fgets(s, sizeof s, f); fclose(f); } puts(s); return 0; }
END
env=$(ORIVON_BUILD=fork node "$SDK" linux env); eval "$env"
orivon-cc "$work/a.c" -o "$work/a.wasm" || exit 1
SITE='{"program":"a.wasm","files":"share"}'

# Small files travel in packs and count as few: `alone` keeps each its own.
project files '{"program":"a.wasm","files":"share","alone":["**"]}'; for n in $(seq 1 4094); do echo "$n" > "share/$n"; done
if sdk build || ! grep -q '4094' "$work/log"; then no limits.too-many-files-refused; else ok limits.too-many-files-refused; fi
sed -i 's/,"alone":\["\*\*"\]//' orivon.json; sdk build && ok limits.4094-files-in-packs || no limits.4094-files-in-packs
project large "$SITE"; head -c $((66 << 20)) /dev/urandom > share/large.bin
sdk build && [ -z "$(find dist -type f -size +64M)" ] && ok limits.over-64-MiB-in-pieces || no limits.over-64-MiB-in-pieces

project native "$SITE"; printf 'linux:\n\t@echo built for this computer\n' > Makefile
sdk linux native && grep -q 'built for this computer' "$work/log" && ok native.make-linux || no native.make-linux
sdk linux libs list && grep -q gtk3 "$work/log" && ok libs.list || no libs.list
sdk linux libs add base gtk3 && ok libs.add || no libs.add
sdk linux data gtk3 share && [ -s share/glib-2.0/schemas/gschemas.compiled ] && ok data.gtk3 || no data.gtk3
if sdk linux libs add nothing; then no libs.add-unknown-refused; else grep -q nothing "$work/log" && ok libs.add-unknown-refused || no libs.add-unknown-refused; fi

project record "$SITE"; echo 'read at the start' > share/a.txt; ln -s "$(cd "$(dirname "$SDK")/../../.." && pwd)/node_modules" node_modules
if sdk build; then
  node "$SDK" preview --port 8931 > "$work/preview.log" 2>&1 & served=$!; sleep 3
  if sdk linux record http://127.0.0.1:8931/ 5 && grep -q 'share/a.txt' orivon-files-ahead.txt; then ok record.names-what-was-read; else no record.names-what-was-read; fi
  kill $served
else no record.build; fi

# A library in no set: said by name, then built by hand with the commands of the page and found.
mkdir -p "$work/need" && cd "$work/need" && echo '#include <pages_probe.h>
int main(void) { return probe() - 7; }' > main.c
printf "project('need', 'c')\nexecutable('need', 'main.c', dependency('pages-probe').partial_dependency())\n" | sed "s/, dependency.*/, dependencies: dependency('pages-probe'))/" > meson.build
sdk init < /dev/null; if sdk build; then no missing.said-by-name; else grep -q 'pages-probe' "$work/log" && ok missing.said-by-name || no missing.said-by-name; fi
mkdir -p "$work/lib" && cd "$work/lib" && echo 'int probe(void);' > pages_probe.h && echo 'int probe(void) { return 7; }' > probe.c && cat > CMakeLists.txt <<'END'
cmake_minimum_required(VERSION 3.10)
project(pages_probe C)
include(GNUInstallDirs)
option(BUILD_SHARED_LIBS "" ON)
add_library(pages_probe probe.c)
file(WRITE ${CMAKE_BINARY_DIR}/pages-probe.pc "prefix=${CMAKE_INSTALL_PREFIX}\nName: pages-probe\nDescription: a probe\nVersion: 1\nLibs: -L\${prefix}/lib -lpages_probe\nCflags: -I\${prefix}/include\n")
install(TARGETS pages_probe DESTINATION lib)
install(FILES pages_probe.h DESTINATION include)
install(FILES ${CMAKE_BINARY_DIR}/pages-probe.pc DESTINATION lib/pkgconfig)
END
# The project's own folder, so that the shared sets stay as they are.
cd "$work/need" && mkdir orivon-libs && unset ORIVON_LIBS ORIVON_PREFIX && sdk linux libs add base; env=$(ORIVON_BUILD=fork node "$SDK" linux env); eval "$env"
case $ORIVON_PREFIX in "$work"/*) ;; *) echo "not ok byhand.own-folder $ORIVON_PREFIX"; exit 1 ;; esac
(cd "$work/lib" && cmake -S . -B out -DCMAKE_INSTALL_PREFIX="$ORIVON_PREFIX" -DBUILD_SHARED_LIBS=OFF -DCMAKE_SKIP_RPATH=ON && cmake --build out && cmake --install out) > "$work/log" 2>&1 && ok byhand.cmake || no byhand.cmake
if [ "$(node "$SDK" linux pkg-config --libs pages-probe 2> "$work/log" | grep -c -- -lpages_probe)" = 1 ]; then ok byhand.pkg-config; else no byhand.pkg-config; fi
ORIVON_BUILD=fork sdk build && ok byhand.project-builds || no byhand.project-builds

# What a closed program owes: the texts are there, and an object file with the kit links again.
cd "$work" || exit 1
unset ORIVON_LIBS ORIVON_PREFIX; env=$(ORIVON_BUILD=fork node "$SDK" linux env); eval "$env"; libs=${ORIVON_PREFIX}
: > log; [ -n "$(find "$libs/.." -path '*licenses*' -name '*LGPL*' -o -path '*licenses*' -iname 'COPYING*' 2> /dev/null | head -1)" ] && ok owed.licence-texts || no owed.licence-texts
[ -n "$(find "$libs/.." -name COMPONENTS.md 2> /dev/null | head -1)" ] && ok owed.components || no owed.components
[ -d "$libs/share/licenses/librsvg" ] && ok owed.librsvg-crates || no owed.librsvg-crates
echo '#include <gtk/gtk.h>
int main(int c, char **v) { return gtk_init_check(&c, &v) ? 0 : 1; }' > g.c
# shellcheck disable=SC2046
{ orivon-cc -c g.c -o g.o $(node "$SDK" linux pkg-config --cflags gtk+-3.0) && orivon-cc g.o -o g.wasm $(node "$SDK" linux pkg-config --libs gtk+-3.0) && [ -s g.wasm ]; } > log 2>&1 && ok owed.relink || no owed.relink
