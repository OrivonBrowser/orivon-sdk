# GTK 4 probes

`list.py <gtk 4.16.12 source> [intro-tests.json]` lists the claims. `probe.c` is one program for the input and platform
claims (`probe <case>`), `compare-all.c` runs GTK's `testsuite/gsk/compare` cases in one program.

| File | What it does |
|---|---|
| `build-demos.sh <gtk src> <native build> <out>` | Compiles gtk4-demo and gtk4-widget-factory with the released kit and gtk4 set |
| `link.sh <out.wasm> <objects>` | Links them (gtk4-demo needs `EXTRA=-Wl,--allow-multiple-definition`) |
| `mksites.mjs <wasm> <files> <out> <cases.json>` | One built site, copied for each case with its own arguments (`ENV:K=V` sets a variable) |
| `many.py <sites> <out> <steps.json> [size]` | A `--many` list for `../run-one.sh` |
| `tabdemos.sh <n...>`, `tabcompare.sh <renderer...>` | Run the demo lists and the compare cases in Orivon, restarting after a case that ended the program |
| `judge.sh <out.png> <actions> <command>`, `linuxdemos.sh` | The same program on Linux under Weston |

| `build-suites.py <gtk src> <native build> <out> [suite...]` | GTK's testsuite (gtk, gdk, gsk, css, reftests), one program a suite |
| `suite-cases.py` | The cases of each suite and their environment |
| `suite-results.py <native build> <suite> <suites dir>` | Each test in the tab beside meson's log on Linux |
| `svg.c` | A program's own SVG, GTK 4 or GTK 3 |

A native GTK 4.16.12 (`-Dbuild-demos=true -Dbuild-testsuite=true -Dvulkan=enabled`) is the judge. Build the sites from a
copy of the checkout that no commit changes: a site built before a commit is refused by `orivon-sdk preview` after it.
The shell scripts hold the paths of the run they were written in (`/tmp/gtk4`); change them at the top.

`node.c` (with `node-subsurface.node`), `clip.c` and `ref-differs.c` build on both sides with `pkg-config gtk4` and print pixels: render node files drawn, a
node cut at 200 places, a reftest's two windows. Name the same `GSK_RENDERER` on both sides: without a graphics card GTK
picks the older `gl` on Linux and `ngl` in a tab. With `ngl`, `label-shadows` differs from its reference on Linux too, and a
shader node is pink; with `cairo`, `scaled-texture-scale` differs at more than half of the cuts, and GSK's `clip` test picks one by chance.

`links.sh` checks that a GTK 4 program links with the set and the gl libraries. `adw.c` and `gsv.c` are a libadwaita and a
GtkSourceView program, linked against the libraries `libs/libadwaita.sh` and `libs/gtksourceview5.sh` build.

`compare-all` takes the folder of the node files relative to the program's files, so the site's files hold `compare/`,
`fonts/` and one `list-<renderer>.txt` a renderer; `TEST_FONT_DIR` names `fonts/`. Leave `lots-of-offscreens-nogl` out of
a list that has to end soon: one of its variants takes minutes in a tab. A GTK built without Vulkan, as the set is,
ends `testsuite/gdk/memorytexture` with a segmentation fault on Linux too: it realizes a Vulkan renderer.
