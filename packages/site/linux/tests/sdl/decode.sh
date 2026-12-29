#!/bin/bash
# The judge for SDL_image, SDL_mixer and SDL_ttf: decode.c built for this machine and for the host reads the same pictures and
# sounds and draws the same text; what both print is compared. Needs sdl2, sdl2-image, sdl2-mixer, sdl2-ttf built (linux and
# wasm), ffmpeg and DejaVu. Output in $W/build/decode.
. "$(dirname "$0")/../../libs/sdl-common.sh"
D=$W/build/decode; T=$D/data; rm -rf "$D"; mkdir -p "$T"
cp "$W/build/sdl-linux/fork/src/SDL_image-release-2.8.8/test/"sample.{png,jpg,bmp,tga,pcx,xpm,qoi,xcf,pnm,ico,cur} "$T/" 2> /dev/null || :   # not every format has a sample
cp "$W/build/sdl-linux/fork/src/SDL-release-2.32.8/test/sample.wav" "$T/"
for f in ogg mp3 flac; do ffmpeg -loglevel error -i "$T/sample.wav" "$T/sample.$f" || exit 1; done
cp /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf "$T/font.ttf"; cp "$UILIBS/../tests/sdl/decode.c" "$D/"
FILES="font.ttf $(cd "$T" && ls sample.*)"; LIBS="-lSDL2_image -lSDL2_mixer -lSDL2_ttf -lSDL2"
own "$D"
(cd "$T" && cc -O2 "$D/decode.c" -o "$D/linux" -I"$LDEPS/include/SDL2" -D_REENTRANT -L"$LDEPS/lib" $LIBS -lfreetype -lwayland-client -lwayland-cursor -lwayland-egl -lEGL -lxkbcommon -lpulse -lm -lpthread -ldl &&
  SDL_AUDIODRIVER=dummy SDL_VIDEODRIVER=dummy DUMP=$T "$D/linux" $FILES > "$D/linux.out") || { echo "decode: the Linux half failed"; exit 1; }
wasm_setup; chown -R orv "$D"
in_wasm "$D" "WASIXCC_RUN_WASM_OPT=$([ "$KIND" = fork ] && echo yes || echo no) wasixcc -O2 decode.c -o decode.wasm -I'$DEPS/include/SDL2' -I'$DEPS/include' -L'$DEPS/lib' -L'$DEPS/lib/pulseaudio' -L'$STANDIN/lib' $LIBS -lfreetype -lpng16 -lz -lpulse -lpulsecommon-16.1 $PULSE_LIBS -lwayland-client -lwayland-cursor -lwayland-egl -lEGL -lGLESv2 -lxkbcommon -lffi" > "$D/build.log" 2>&1 || { first_errors "$D/build.log"; exit 1; }
cp "$D/decode.wasm" "$T/"; mkdir "$T/out"; (cd "$T" && HOSTRUN_ROOT=$T SHIM=$SHIM SDL_AUDIODRIVER=dummy SDL_VIDEODRIVER=dummy DUMP=/out timeout -k 5 300 bash "$HERE/hostrun" ./decode.wasm $FILES > "$D/host.out" 2> "$D/host.err")
# MP3 alone is decoded in floating point, with SIMD on one side and without on the other: its samples may be one step apart.
python3 -I - "$T/sample.mp3.raw" "$T/out/sample.mp3.raw" <<'END' || exit 1
import array, sys
a, b = (array.array('h', open(p, 'rb').read()) for p in sys.argv[1:])
far = max(abs(x - y) for x, y in zip(a, b)) if len(a) == len(b) else 65536
print('decode: mp3 samples at most %d apart, %d of %d differ' % (far, sum(x != y for x, y in zip(a, b)), len(a)))
sys.exit(far > 1)
END
if diff <(grep -v mp3: "$D/linux.out") <(grep -v mp3: "$D/host.out"); then echo "decode: the other $(grep -vc mp3: "$D/linux.out") lines are the same on both"; else head -5 "$D/host.err"; exit 1; fi
