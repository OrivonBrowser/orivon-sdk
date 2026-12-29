#!/bin/bash
# run.sh <folder> [linux] [tab]: builds every probe here and runs it, on this machine (Mesa; win.c under a headless
# Weston) and in Orivon. One line a check. eval "$(orivon-sdk linux env)" first with ORIVON_BUILD=eh, and set
# ORIVON_PREFIX to a copy of the sets with libraries built from this tree (gpu/gl/build.sh eh).
set -eu
here=$(cd "$(dirname "$0")" && pwd); out=$(mkdir -p "${1:?}" && cd "$1" && pwd); shift
[ $# != 0 ] || set -- linux tab
: "${ORIVON_KIT:?}" "${ORIVON_PREFIX:?}"
export WASIXCC_WASM_EXCEPTIONS=yes WASIXCC_PIC=no WASIXCC_RUN_WASM_OPT=no
python3 "$here/enums.py" "$here"/../../../../gpu/gl/include/GLES{2/gl2,3/gl3}.h > "$out/enums.inc"
xml=/usr/share/wayland-protocols/stable/xdg-shell/xdg-shell.xml
wayland-scanner client-header "$xml" "$out/xdg-shell-client-protocol.h"; wayland-scanner private-code "$xml" "$out/xdg-shell-protocol.c"
probes="enums funcs egl limits getters win ext deriv stream loops two handles intclear pack choose threads names"
for p in $probes; do
  extra=(); [[ $p != win && $p != two ]] || extra=("$out/xdg-shell-protocol.c")
  "$ORIVON_KIT/toolchain/bin/wasixcc" -O1 -w -I"$ORIVON_PREFIX/include" -I"$out" -I"$here" "$here/$p.c" "${extra[@]}" -L"$ORIVON_PREFIX/lib" \
    -lEGL -lGLESv2 -lwayland-egl -lwayland-client -lffi -lm -o "$out/$p.wasm"
  gcc -O1 -w -I"$out" -I"$here" "$here/$p.c" "${extra[@]}" -o "$out/$p.linux" -lEGL -lGLESv2 -lwayland-client -lwayland-egl -lm -lpthread
done
chmod -R a+rwX "$out"
echo '[{"type":"expect","text":"end","limit":60000}]' > "$out/end.json"
for side in "$@"; do
  for p in $probes; do
    args=(); [ "$p" != limits ] || args=(memory)
    case $side in
      linux)
        if [[ $p = win || $p = two ]]; then
          mkdir -p -m 700 "$out/xrt"
          XDG_RUNTIME_DIR="$out/xrt" weston --backend=headless --socket=probe > "$out/weston.log" 2>&1 & weston=$!
          sleep 2; XDG_RUNTIME_DIR="$out/xrt" WAYLAND_DISPLAY=probe timeout -k 5 15 "$out/$p.linux" > "$out/$p.linux.txt" 2> /dev/null || true; kill $weston
        else EGL_PLATFORM=surfaceless timeout -k 5 60 "$out/$p.linux" "${args[@]}" > "$out/$p.linux.txt" 2> /dev/null || true; fi
        echo "linux $p: $(grep -c '^ok' "$out/$p.linux.txt") ok, $(grep -c '^not ok' "$out/$p.linux.txt") not ok" ;;
      tab)
        bash "$here/../../run-one.sh" "$out/$p.wasm" "${args[@]}" --script "$out/end.json" --timeout 90 --size 400x300 --out "$out/$p" > "$out/$p.log" 2>&1 || true
        echo "tab $p: $(grep -c '^ok' "$out/$p/output.txt") ok, $(grep -c '^not ok' "$out/$p/output.txt") not ok"; grep '^not ok' "$out/$p/output.txt" || true ;;
    esac
  done
done
