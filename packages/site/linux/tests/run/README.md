# Running programs, in a tab and on Linux

The same program, the same steps, two pictures, and a comparison. Every run ends by itself.

| File | What it does |
|---|---|
| `open.mjs <program.wasm> [args]` | The program in the display's page, in headless Chromium: pictures, `output.txt`, `result.json` |
| `linux.sh <program> [args]` | The same program built for this computer, under Weston: the same files, and `protocol.log` |
| `net/` | With `--net`, the page's `orivon.net`: TCP and UDP to this computer through a relay |
| `net/dht.mjs` | qBittorrent in two pages, or in one with a libtorrent here, moving a torrent found by DHT alone |
| `pentobi-move.mjs` | Pentobi: a piece picked, walked onto the start field with the keys, played, and the program quit |
| `compare.mjs <linux.png> <tab.png>` | SAME or DIFFERENT, `--diff` marks the areas |
| `matrix.mjs` | The programs of `programs.json`, how far each comes, into `docs/programs.md` |
| `bench.mjs` | Frames, uploads and processor use of the page at 1920x1080 |
| `hidden.mjs <program.wasm>` | Processor time, uploads and drawing while the tab is seen, behind another tab and scrolled away; needs Xvfb |
| `test/mpv-scalers.test.ts` | With `ORIVON_MPV_GPU`, a built mpv: `--vo=gpu` draws with its scalers |
| `crash.mjs <folder>` | Built programs on one display, then the graphics process is crashed: what goes on, what is told, what starts after |
| `clients/` | Wayland programs in C: shared memory (`shm`), the seat (`input`), popups (`popup`), a window that changes at every frame (`anim`, `--scroll`); `weston.sh` builds Weston's `simple-shm` |
| `standin/` | An `openDisplay` with a fixed surface, used while `src/page/` has none |

```bash
npm install
bash tests/run/clients/build.sh linux build/clients
tests/run/linux.sh build/clients/input --script steps.json --out build/linux
node tests/run/open.mjs input.wasm --script steps.json --out build/tab
node tests/run/compare.mjs build/linux/first.png build/tab/first.png
```

`bench.mjs <anim.wasm> -- --scroll` measures a program; with none it measures the stand-in. Uploads and copies are
counted in the display's Worker alone: a program's threads wait where nothing else can run in them.

```bash
# The clients for the tab, with libwayland built for fork() (libs/wayland.sh) and the C library's env sourced.
DEPS=<prefix> bash tests/run/clients/build.sh wasm build/clients-wasm
```

Linux needs `weston`, `Xvfb`, `xdotool`, `wl-clipboard` and `wayland-scanner`, and `ORIVON_B`, a checkout of the C
library, whose `libc/test.sh` is the sandbox the program runs in. The tab needs Playwright and its Chromium, and, once
the display is the package's own, `SHIM`, a checkout of `orivon-shim`.

Both sides take `--size WxH`, `--env K=V`, `--files <folder>` (the program's working directory), `--timeout <seconds>`
and `--script <steps.json>`, a list such as:

```json
[{ "type": "still" }, { "type": "shot", "name": "first" }, { "type": "click", "x": 100, "y": 200 },
 { "type": "key", "key": "Control+c" }, { "type": "expect", "text": "copied" }]
```

Steps: `still`, `shot`, `click`, `move`, `down`, `up`, `wheel`, `key`, `keydown`, `keyup` (the tab alone), `type`, `resize`, `sleep`, `expect`, `copy`,
`paste`, `drawn` (until something is drawn in a box, in the tab alone); `lib/steps.mjs` has their fields. Coordinates are pixels of the output. With no script: wait, then `first.png`.

Weston's output cannot change size under a program, so after a `resize` Linux's pictures are listed as `unjudged`.
On Linux the window fills the output by Weston's kiosk shell, so a program that asked to be maximized is fullscreen there.
