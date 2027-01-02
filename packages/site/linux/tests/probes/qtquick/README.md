# Qt Quick probes

`claims.py <qml folder of the set>` lists every exported type (`types.tsv`). `build.sh <linux|wasm> runner <build>` builds
`qmlrun`, which loads a QML file from disk with every module linked in. The probes of `qml/`:

| File | What it asks | How it is judged |
|---|---|---|
| `types.qml` (with `types.js` = `.pragma library\nvar types = [[module, type, how]...]` made from `types.tsv`; args: first index, then `Module/Type` to skip) | each type is made | the same lines on Linux |
| `gfx.qml [picture]` | scene graph, effects, canvas, shapes, text, particles | pixels and picture beside Linux |
| `particles.qml` | every way ImageParticle draws (`dot.png` beside it: 16x16) | `ok` lines |
| `windows.qml [n]` | n top-level windows | `ok` lines |
| `data.qml [again]` with `w.js`, `list.xml`, `QML_XHR_ALLOW_FILE_READ=1` | storage, settings, worker, XHR, locale | the same lines on Linux |
| `input.qml` with steps `input.json` | controls driven by mouse, wheel and keys | the lines the Qt documentation gives |
| `styles.qml [picture]` with `QT_QUICK_CONTROLS_STYLE` | every control in each style | picture beside Linux |
| `pal.qml` | palette and font | the same lines on Linux |

In the tab: `../run-one.sh <build>/qmlrun.wasm --files <folder> --script <steps> -- <file.qml>`. On Linux: `linux-run.sh <folder>
<build>/qmlrun <file.qml>` (a Weston with its socket `wl-qq` under `$TMPDIR/xrt`, and a Qt 6.8 of this computer).
`build-ex.sh <example folders>` builds qtdeclarative's examples, `run-ex.py <names>` opens them.
`found/` holds programs that show faults not mended.
`fingers/` is one program for touch (a Flickable, a PinchArea, a PinchHandler) and for dead keys through each of Qt's input
contexts: `build.sh wasm fingers <build>`, then `../run-one.sh fingers/hands.mjs <build>/fingers.wasm <out>` (the program named `.wasm`).
