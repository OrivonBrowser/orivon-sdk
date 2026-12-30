# A program's site in Orivon

The other folders here run programs in plain Chromium. These specs run them in Orivon: a site made the way a developer
makes one, served from this computer, opened in a tab of a built browser checkout.

| File | What it proves |
|---|---|
| `sites.json`, `sites.mjs` | The sites: a program, its files and arguments; built with `orivon-sdk` of this checkout |
| `e2e-drop.test.ts` | A file dragged from the computer onto Mousepad, saved over; a folder refused with a line |
| `e2e-programs.test.ts` | A window drawn, keys and clicks, two tabs, a hidden tab at rest, the clipboard of a terminal, what a program saves |
| `e2e-keys.test.ts` | Which keys reach a program and which the browser keeps |
| `e2e-platform.test.ts` | Shared memory in a Worker, WebGL2, WebGPU, the clipboard, the save picker, the microphone question, sound |
| `e2e-webgpu.test.ts` | The question for the graphics card: allowed, blocked and closed |
| `e2e-chooser.test.ts` | A GTK program's file chooser: open, change, save, and its own dialog |
| `e2e-portal.test.ts`, `portal.c` | The portal's chooser for a folder, several places to save and several files, worked on with ordinary calls |
| `e2e-saves.test.ts` | vim, Mousepad and FeatherPad saving over a picked file, each in its own way; needs `picked-page.mjs <site dist> <orivon-shim checkout>` run on each of their sites |
| `e2e-toolkits.test.ts` | GTK 3's widget factory, xterm through Xwayland, vkQuake: drawn and answering |
| `e2e-tunnel.test.ts` | A program in an installed app with the person's tunnel on: what it dials leaves through the proxy |
| `e2e-scummvm.test.ts` | A game saved from ScummVM's menu is listed at the next visit |
| `e2e-torrent.test.ts`, `peers.ts` | qBittorrent in two tabs: a 5 MB torrent found by an HTTP tracker, a UDP tracker or DHT, whichever `torrent.mjs` named in it; the network is asked about once a site. The HTTP and UDP trackers pass; **DHT is red** in Orivon: the node is never asked |
| `e2e-mic.test.ts` | A program that records: the microphone question, yes and no |
| `e2e-doom.test.ts` | A game: drawn, heard after a press, quiet in a hidden tab |
| `e2e-gallery.test.ts` | Each program in a browser of its own: drawn, takes input, ends |
| `e2e-editor.test.ts` | vim in a terminal saves the safe way and finds its file at the next visit |
| `e2e-lasting.test.ts`, `keep.c` | A save cut off by a closed tab, an ended and a killed browser leaves a whole file |
| `e2e-many.test.ts`, `hog.c` | Ten programs in ten tabs with no console error; a program that takes 3 GiB |
| `e2e-grants.test.ts` | What a site was allowed, listed under the key and in Settings |
| `e2e-isolation.test.ts` | What isolates a page served from this computer |
| `e2e-startup.test.ts` | Times from the address to the first window (`ORIVON_LINUX_STARTUP=1`) |
| `e2e-opened.test.ts` | Programs of the built archive (GTK 4, Calculator, Qt widgets and Qt Quick, mpv with sound, xterm, foot, es2gears): drawn, a key and a click answered, closed with its tab, no console error. `ORIVON_LINUX_ONLY=name,name` runs some |
| `e2e-over-time.test.ts` | One tab twenty times, twenty tabs at once and closed, split view, five minutes in the background (`ORIVON_LINUX_AWAY_MS` shortens it) |
| `e2e-templates.test.ts` | The templates' sites: drawn, input answered, closed, no console error. `ORIVON_LINUX_SITES` names a folder with a built project for each template |
| `open.mjs`, `lib/` | Any program, or a built site, in a tab of Orivon: the steps and files of `../run/open.mjs`, and what Orivon asked. `../systems/` runs it on every system |
| `coverage.mjs` | What counted runs reached of `src/`, and with `--missing` what they never did |
| `support.ts`, `run.mjs` | What the specs share; copies them into the checkout, runs them, removes them |

## One program, without a spec

```bash
export ORIVON=<browser checkout, built by scripts/build/build-e2e.mjs>
node tests/orivon/open.mjs <program.wasm> [args] [--files <folder>] [--env K=V] [--script steps.json] [--size WxH] [--out <folder>]
```

It makes the program's site with this checkout's `orivon-sdk`, serves it with `orivon-sdk preview`, starts Orivon unseen
(on Linux it starts itself again on a virtual display) and answers what Orivon asks (`--answer allow|block|escape`).
`--project` opens a built project and `--url` an address already served. `--profile <folder> --keep-profile` keeps a
profile between runs, with its port, so that what a site saved is found again. Orivon keeps no grant for a site of this
computer past a browser, so it is asked again. `--flag=<switch>` adds a Chromium
switch. The browser draws with SwiftShader, as in `../run`; `ORIVON_LINUX_CARD=1` leaves the drawing to the computer's
graphics card, and `ANGLE` picks another backend. `TMPDIR` holds the profile.

The steps are those of `../run/lib/steps.mjs`, with `reload`, `hide`, `show`, `zoom` (`"to": "in"`, `"out"` or `"reset"`)
and `close`. The tab's view is exactly `--size` by sizing the window (`viewport` in `result.json` says `window`; where
that fails it is `emulation`). After a `zoom`, coordinates and pictures are in the page's CSS pixels. What the program
said is what its console lines say. `result.json` holds what `../run/open.mjs` writes and `questions`, `errors`,
`workers`, `documents` (how often the tab loaded: the output, errors and exit are the last one's), `firstWindowMs`, `renderer`, `adapter`, `viewport`, `memoryMb` and `seconds`.

`--many <list.json>` runs a list in one browser, a tab after another, each entry named as the options are:
`[{"program": "a.wasm", "files": "a.files", "args": [], "env": {}, "script": "s.json", "size": "800x600", "out": "out/a"}]`.

## Counting what ran

`--coverage <file>`, in this `open.mjs` or in `../run/open.mjs`, builds the display with a counter in every function,
branch, `case` and `catch` (into `dist-coverage/`, never `dist/`) and writes the ones that ran. With
`ORIVON_LINUX_COVERAGE=1` in the shell every run that names no file writes one of its own into
`ORIVON_LINUX_COVERAGE_DIR` (else `orivon-linux-cov` of the temporary folder), so a whole script of probes is counted.

```bash
node tests/orivon/open.mjs app.wasm --coverage out/app.cov
node tests/orivon/coverage.mjs out/*.cov --of src/display/wire --missing
```

A game's sound is judged only against a sound server that keeps real time and plays nothing:
`pulseaudio -D -n --load=module-null-sink --load="module-native-protocol-unix socket=/tmp/pa auth-anonymous=1"`, then
`PULSE_SERVER=unix:/tmp/pa` before the run.

```bash
node tests/orivon/torrent.mjs <folder of .wasm programs> [http|udp|dht]
node tests/orivon/sites.mjs <out> <folder of .wasm programs>
ORIVON_LINUX_SITES=<out> xvfb-run -a node tests/orivon/run.mjs <browser checkout, built by scripts/build/build-e2e.mjs>
```

The programs: `input.wasm` and `shm.wasm` are `tests/run/clients`, `foot.wasm` is foot with `foot.files/termdemo.wasm`
(`tests/run/clients/termdemo.c`), `save.wasm` is `save.c` with any `save.files/`, `doom.wasm` is Chocolate Doom with
`doom.files/freedoom2.wad`, `vkcube.wasm` is `programs/vkcube.sh`, `mic.wasm` is PulseAudio's `pacat` (`libs/pulse.sh`),
`mousepad.wasm` and `vim.wasm` are those programs; `mousepad.files` holds the compiled schemas, GTK's and its own.
`dial.wasm` is `dial.c`; `qbittorrent.wasm` is the program as `programs/qbittorrent.sh` leaves it before the host's
rewriting; `scummvm.wasm`, `vkquake.wasm`, `xterm.wasm`, `gtk3-widget-factory.wasm` and `featherpad.wasm` are those
programs with their `.files`. Every site is built again in one run of `sites.mjs`: building some leaves the others stale.
`portal.wasm` is `portal.c` linked with GIO (`pkg-config --static gio-2.0`); `chooser.wasm` is `chooser.c` linked with GTK 3, its `chooser.files/glib-2.0/schemas/gschemas.compiled` with it. A site whose program is missing is left out and its specs are skipped.

`vimterm.wasm` is foot with `vim` (the C library's `programs/term/vim.sh`) at `vimterm.files/usr/bin/vim`; `keep.wasm` and
`hog.wasm` are the files of those names; `gtkedit` and `mousepad` are Mousepad, the second with `picked-page.mjs` run on it.
`gtk4-widget-factory.wasm`, `gnome-calculator.wasm`, `qt-gallery.wasm` and `mpv-gpu.wasm` are the programs of the built archive (`tools/deps.sh get programs`), `.files` their folders (for the GTK ones, `.files/share` is the `share` folder of the archive's);
`gtk4-demo.wasm` is GTK 4's demo (`GTK_DEMOS=true KIND=fork libs/gtk4.sh wasm`) with the same files as the widget factory; `qtquick.wasm` is a Qt Quick scene (`tests/qt/quick`) that prints a key and a click. mpv is started with its default output, which draws a black window when it scales 720p chroma (see its site's arguments).
A browser checkout that cannot fetch the nodes' files from IPFS is built with those packages left out of `src/packages/preinstalled.ts`, in that checkout alone.

The GTK programs need the package packed with `--deps <libraries>` where that option exists.
