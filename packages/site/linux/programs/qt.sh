#!/bin/bash
# qt.sh linux|wasm|data <gallery|quick|controls|moving|featherpad>: the Qt programs, built by tests/qt/programs.sh against the Qt of
# libs/ into $W/dist/qt-<name>. data writes share/: the fonts and their settings. Pictures: tests/run/linux.sh and tests/run/open.mjs.
. "$(dirname "$0")/../libs/qt-common.sh"
UI=$(cd "$(dirname "$0")/.." && pwd)
step=${1:?linux|wasm|data} name=${2:?gallery|quick|controls|moving|featherpad}
case $name in gallery) bin=galleryshot ;; quick) bin=quickshot ;; controls) bin=galleryexample ;; moving) bin=moving ;; featherpad) bin=featherpad/featherpad ;; *) exit 64 ;; esac
case $name in featherpad) dist=${DIST_DIR:-$W/dist}/featherpad ;; *) dist=${DIST_DIR:-$W/dist}/qt-$name ;; esac
case $step in
  linux) bash "$UI/tests/qt/programs.sh" linux "$name" ;;
  wasm)
    bash "$UI/tests/qt/programs.sh" wasm "$name" || exit 1
    mkdir -p "$dist"; cp "$OUT/programs-wasm/$name/build/$bin" "$dist/app.wasm"
    ls -l "$dist/app.wasm" ;;
  data)
    mkdir -p "$dist/share/usr/share/fonts"
    # fonts.conf beside the program, the faces where it says they are.
    (cd "$UI" && node -e "import('./serve/files.js').then(({fonts}) => { const fs = require('fs'); for (const [n, c] of fonts('/usr/share/fonts/truetype/dejavu')) fs.writeFileSync('$dist/share/' + (n === 'fonts.conf' ? n : 'usr/share/fonts/' + n), c) })")
    # X11's Compose tables, for dead keys: a run sets XLOCALEDIR=/orivon/app/locale.
    (cd "$UI" && node -e "import('./serve/files.js').then(({compose}) => { const fs = require('fs'), path = require('path'); for (const [n, c] of compose('/usr/share/X11/locale')) { const to = path.join('$dist/share/locale', n); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, c) } })") ;;
  *) exit 64 ;;
esac
