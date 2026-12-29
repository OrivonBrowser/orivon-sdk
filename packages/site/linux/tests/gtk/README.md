# Tests of GTK

| File | What it does |
|---|---|
| `with-weston.sh` | A Weston with a pointer and a keyboard (in an Xvfb of its own) around one command; the judge of GTK programs and their suites |
| `suites.sh` | GTK's own test suites, natively (`libs/gtk3.sh test-linux`) |
| `run-wasm.sh`, `run-wasm.ts` | A GTK program on the program host and the Wayland server in Node, no browser: the screen as a PNG, time to the first frame |
| `tab.sh` | A GTK program in a real tab (`tests/run/open.mjs`), with a picture |
| `guest-root.sh` | What the program finds as `/`: compiled schemas, icon caches, fonts, keyboard layouts |

`GSK_RENDERER=cairo` picks GTK 4's software renderer. A program built for publishing is rewritten once by the host's
`scripts/wasix-runnable.mjs`, which takes about nine seconds off the start of a GTK program.

In a page, GTK needs its data as files of the program: compiled GSettings schemas, icon themes with their caches, fonts
with a `fonts.conf`, and XKB data (`XKB_CONFIG_ROOT`): libxkbcommon builds a keymap before the display sends its own.
