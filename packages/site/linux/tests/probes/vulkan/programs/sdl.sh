#!/bin/bash
# sdl.sh: SDL 3.2.24's GPU tests and its Vulkan window test, unmodified, for the tab ($O/wasm) and this computer ($O/out).
. "$(dirname "$0")/lib.sh"
get sdl3 libsdl-org/SDL refs/tags/release-3.2.24 66c374ee7f786abcd8592d18fc5b18b1e3f1c67e923867eee5f9c503cb253afd
kit fork
W="$(orivon-pkg-config --static --libs vulkan)"
t=$S/sdl3/test
libs=$(orivon-pkg-config --static --libs sdl3 wayland-client)
for p in testgpu_simple_clear testgpu_spinning_cube testvulkan; do
  orivon-cc -O2 $(orivon-pkg-config --cflags sdl3) -I"$t" "$t/$p.c" -lSDL3_test $libs $W -lm -o "$O/wasm/$p.wasm" 2> "$O/$p.log" && echo "ok $p.build" || echo "not ok $p.build $(grep -m3 -E 'error|undefined' "$O/$p.log" | tr '\n' ' ')"
done
if pkg-config --exists sdl3; then sys="$(pkg-config --cflags --libs sdl3) -lSDL3_test"; else
  if [ ! -f "$O/sdl3-native/inst/lib/libSDL3.so" ]; then
    cmake -S "$S/sdl3" -B "$O/sdl3-native" -G Ninja -DCMAKE_BUILD_TYPE=Release -DSDL_TEST_LIBRARY=ON -DSDL_SHARED=ON -DSDL_STATIC=ON -DCMAKE_INSTALL_PREFIX="$O/sdl3-native/inst" -DCMAKE_INSTALL_LIBDIR=lib > "$O/sdl3-native.log" 2>&1
    ninja -C "$O/sdl3-native" -j2 >> "$O/sdl3-native.log" 2>&1; cmake --install "$O/sdl3-native" >> "$O/sdl3-native.log" 2>&1
  fi
  sys="-I$O/sdl3-native/inst/include $O/sdl3-native/inst/lib/libSDL3_test.a $O/sdl3-native/inst/lib/libSDL3.so -Wl,-rpath,$O/sdl3-native/inst/lib"
fi
for p in testgpu_simple_clear testgpu_spinning_cube testvulkan; do
  gcc -O2 -I"$t" "$t/$p.c" $sys -lm -o "$O/out/$p" 2> "$O/$p.native.log" && echo "ok $p.linux-build" || echo "not ok $p.linux-build"
done
