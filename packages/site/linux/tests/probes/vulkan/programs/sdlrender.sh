#!/bin/bash
# sdlrender.sh (after sdl.sh, which fetches SDL): SDL's own render suite (testautomation --filter Render), which compares
# pixels, with SDL_RENDER_DRIVER=vulkan and =gpu, here and in Orivon; and testsprite with each. Out: $O/sdlrender.
. "$(dirname "$0")/lib.sh"
kit fork
t=$S/sdl3/test; o=$O/sdlrender; mkdir -p "$o/out"
libs="$(orivon-pkg-config --static --libs sdl3 wayland-client) $(orivon-pkg-config --static --libs vulkan) -lm"
flags="$(orivon-pkg-config --cflags sdl3) -I$t"
orivon-cc -O2 $flags "$t"/testautomation*.c -lSDL3_test $libs -o "$O/wasm/testautomation.wasm" 2> "$o/auto.log" && echo "ok testautomation.build" || echo "not ok testautomation.build $(grep -m3 -E 'error|undefined' "$o/auto.log" | tr '\n' ' ')"
orivon-cc -O2 $flags "$t/testsprite.c" "$t/testutils.c" -lSDL3_test $libs -o "$O/wasm/testsprite.wasm" 2> "$o/sprite.log" && echo "ok testsprite.build" || echo "not ok testsprite.build $(grep -m3 -E 'error|undefined' "$o/sprite.log" | tr '\n' ' ')"
i=$O/sdl3-native/inst
sys="-I$i/include -I$t $i/lib/libSDL3_test.a $i/lib/libSDL3.so -Wl,-rpath,$i/lib -lm"
gcc -O2 "$t"/testautomation*.c $sys -o "$O/out/testautomation" 2> "$o/auto.native.log" && echo "ok testautomation.linux-build" || echo "not ok testautomation.linux-build"
for d in vulkan gpu; do
  ( cd "$o" && SDL_AUDIO_DRIVER=dummy SDL_RENDER_DRIVER=$d "$here/linux.sh" "$o/out" "linux-$d" 150 800 600 "$O/out/testautomation" --filter Render )
  echo "linux $d: $(grep -E 'Suite Summary|Run Summary' "$o/out/linux-$d.out" | tail -1)"
  printf '[{"type":"expect","text":"Run Summary","limit":300000}]' > "$o/steps.json"; chmod -R a+rwX "$o"
  OTIME=400 bash "$here/../../run-one.sh" "$O/wasm/testautomation.wasm" --env SDL_RENDER_DRIVER=$d --env SDL_AUDIO_DRIVER=dummy --script "$o/steps.json" --timeout 320 --out "$o/out/tab-$d" -- --filter Render > "$o/tab-$d.log" 2>&1 || true
  echo "tab $d: $(grep -E 'Suite Summary|Run Summary' "$o/out/tab-$d/output.txt" | tail -1)"
done
