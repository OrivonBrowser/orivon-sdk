# Programs

Programs built as their projects released them. Two sets: games, and everyday programs.

## Games

Programs built as their projects released them: `<name>.sh fetch linux wasm data test-linux`, with `W` and the C library's
environment set and the libraries of `libs/` built into `$W/deps/<KIND>`. `wasm` writes `$W/dist/<name>/app.wasm`, `data`
writes `share/` beside it, `test-linux` keeps the picture of the same source on this machine under Weston.

| Program | Needs |
|---|---|
| `chocolate-doom.sh`, `scummvm.sh` | SDL 2 with Wayland video and PulseAudio |
| `sopwith.sh`, `sdl3-snake.sh` | SDL 2 and SDL 3: two games taken as they are |
| `vkcube.sh` | the Vulkan library of `gpu/vk`; `linked/vulkan-dlopen.c` answers volk's `dlopen` with it |
| `vkquake.sh` | the same, and SDL 2 built with its Vulkan support |
| `supertuxkart.sh` | `KIND=eh`: the libraries with exceptions; it builds Vorbis, OpenAL Soft, Mbed TLS and curl itself; `linked/sdl-eh.h` is what SDL takes for that build |

Run in a tab: `tests/run/open.mjs $W/dist/<name>/app.wasm --files $W/dist/<name>/share`.

## Everyday programs

One recipe each, sourcing `../libs/common.sh`, as the libraries' recipes do.

| Recipe | Program |
|---|---|
| `foot.sh` | foot, a Wayland terminal; `foot.files/` and the script's `files` step make what its site ships |
| `mpv.sh` | mpv with software decoding, into a shared memory window or through OpenGL ES; sound through PulseAudio |
| `swayimg.sh` | swayimg, a picture viewer (PNG, JPEG) |
| `schismtracker.sh` | Schism Tracker, a player of tracker modules with a window, over SDL 2 |

```bash
bash programs/foot.sh fetch linux wasm        # needs the C library's env; libraries are built on the way
# vim for the shell to run: the C library's programs/term/ncurses.sh and vim.sh, then VIM_WASM=<its vim> for foot.sh wasm
ORIVON_B=<C library> tests/run/linux.sh <deps>/linux/bin/foot --env SHELL=/bin/sh --env LANG=C.UTF-8 --env 'PS1=$ ' \
  --script tests/run/steps/foot-vim.json -- -f 'DejaVu Sans Mono:size=10'
node tests/run/open.mjs <work>/fork/programs/foot.wasm --files <work>/fork/programs/foot.files --env LANG=C.UTF-8 \
  --env 'PS1=$ ' --script tests/run/steps/foot-vim.json -- -f 'DejaVu Sans Mono:size=10'
```

`tests/run/steps/foot-windows.json` (files made with `FOOT_WINDOWS=1`) runs `foot --server` from the shell and opens three windows of it:
two programs at once, one with three windows.

The two pictures differ where Weston draws its pointer and where the two builds of vim draw their ruler.

mpv, once built (`mpv.sh fetch linux wasm`), plays the clip its recipe makes:

```bash
node tests/run/open.mjs <work>/fork/programs/mpv.wasm --files <work>/fork/programs/mpv.files --script tests/run/steps/mpv.json \
  -- --no-config --vo=wlshm --ao=null --keep-open=yes clip.mp4
```

The picture viewer and the player:

```bash
node tests/run/open.mjs <work>/fork/programs/swayimg.wasm --files <work>/fork/programs/swayimg.files \
  --script tests/run/steps/swayimg.json -- pictures/a.png pictures/b.jpg
node tests/run/open.mjs <work>/fork/programs/schismtracker.wasm --files <work>/fork/programs/schismtracker.files \
  --script tests/run/steps/schismtracker.json -- scale.mod
```

## Measured

Headless Chromium on a four-core machine running other builds (load 20 to 33), so times are several times a quiet one's.

| Program | Program file served | First window | Differs from Linux |
|---|---|---|---|
| Schism Tracker | 11.9 MB | - | not compared: it opens its module, plays it (F5) and counts the time |
| foot | 6.4 MB (21.6 MB with debugging sections) | about 1.8 s from the start of its kernel | Weston's pointer in the picture |
| swayimg | 7.9 MB | - | the colour where no window is |
| mpv, `--vo=wlshm` | - | - | nothing in the last frame |
| mpv, `--vo=gpu` | - | - | with `--use-angle=gl-egl` it draws right; SwiftShader draws its `rgba16f` passes wrong (`--fbo-format=rgba8` avoids them) |
| Program | Program file | Files of its site | First window | Processor when still | Differs from Linux |
|---|---|---|---|---|---|
| foot | 21 MB | 6 MB with vim | 5.7 s | 1.2 % of a core, the idle page | Weston's pointer in the picture |
| mpv, `--vo=wlshm` | 50 MB | the clip | - | - | nothing in the last frame; 27 of 120 frames dropped on the busy machine |
| mpv, `--vo=gpu` | 50 MB | the clip | - | - | wrong colours: an upload over 64 KiB is refused where the program's memory is not shared with the display |

- A start is the host reading, rewriting and compiling the program, then the program's own first frame. `ship` of
  `libs/common.sh` strips the debugging sections and rewrites once (`wasix-runnable.mjs`); meson builds are release
  builds (the default is `-O0 -g`). Together foot's start went from about 4.8 s to 1.8 s on the busy machine.
- fontconfig reads every font at a start without a cache: a recipe ships one (`libs/fc-cache.sh`).
- mpv: decoding the 640x360 MPEG-4 clip costs 3.8 ms a frame, the whole `--vo=wlshm` path 65 ms at 800x600 and about
  33 ms with `--sws-scaler=fast-bilinear` or with no scaling (measured before the next line's patch).
- mpv asks swscale for full chroma by default, and two C loops took 95 % of that. With WebAssembly's vectors
  (`libs/patches/ffmpeg`) a 1280x720 frame converts in 3.6 to 5 ms in place of 16, the same bytes. On a busy machine
  (load 20) 1280x720 at 30 a second with the defaults and `--vo=wlshm` now ends with its clip, a fifth of the frames dropped.
- A ten minute clip with sound (`tests/run/steps/mpv-long.json`, `--vo=wlshm --ao=pulse --sws-scaler=fast-bilinear
  --framedrop=decoder+vo`) stays with its sound: the difference is 24 ms in the middle of the samples and 9 ms at the end,
  and never accumulates, though the busy machine drops half the frames and there are spikes of some seconds. With the
  default scaler or `--vo=gpu` on software OpenGL the same machine falls minutes behind.

`app.wasm` is the small one a page is given, with `.br` and `.gz` copies; the file with names and debug information stays
in the build folder.

Programs built as their projects released them: `<name>.sh fetch linux wasm data test-linux`, with `W` and the C library's
environment set and the libraries of `libs/` built into `$W/deps/<KIND>`. `wasm` writes `$W/dist/<name>/app.wasm`, `data`
writes `share/` beside it, `test-linux` keeps the picture of the same source on this machine under Weston.

| Program | Needs |
|---|---|
| `chocolate-doom.sh`, `scummvm.sh` | SDL 2 with Wayland video and PulseAudio |
| `sopwith.sh`, `sdl3-snake.sh` | SDL 2 and SDL 3: two games taken as they are |
| `vkcube.sh` | the Vulkan library of `gpu/vk`; `linked/vulkan-dlopen.c` answers volk's `dlopen` with it |
| `vkquake.sh` | the same, and SDL 2 built with its Vulkan support |
| `supertuxkart.sh` | `KIND=eh`: the libraries with exceptions; it builds Vorbis, OpenAL Soft, Mbed TLS and curl itself; `linked/sdl-eh.h` is what SDL takes for that build |

`app.wasm` is the small one a page is given, with `.br` and `.gz` copies; the file with names and debug information stays
in the build folder.

Run in a tab: `tests/run/open.mjs $W/dist/<name>/app.wasm --files $W/dist/<name>/share`.

## The PDF viewer

`zathura.sh fetch wasm data` writes `$W/dist/zathura/`. In a tab a 100 page PDF opens, turns, jumps to a page, finds a word
and zooms; the pages match those of the same release under Weston but for the title bar (Weston's kiosk has none) and the
font that stands for Helvetica.

```bash
. programs/gtk-env.sh
node tests/run/open.mjs $W/dist/zathura/app.wasm --files <a folder with share/ and doc.pdf> "${GTK_ENV[@]}" \
  --script tests/run/steps/zathura.json -- -p /orivon/app/share/zathura-plugins /orivon/app/doc.pdf
```

## How far each game comes

In headless Chromium with the display's OpenGL ES and Vulkan decoders connected, on a busy 4-core machine with no graphics
card (SwiftShader), so no rate here says anything about a real one.

| Program | Size | In a tab | What differs or stops it |
|---|---|---|---|
| Chocolate Doom | 6.2 MB, data 28 MB | Title, menu, a level by keys and by the mouse with the pointer locked, music and effects, a saved game, quit from its menu, loaded at the next start (`tests/run/games/doom.mjs`); Alt+Enter to fullscreen and back, and the browser leaving it, were run by hand | The window fills the page. Its text screen after quitting waits for a key, as on Linux |
| ScummVM | 23 MB, data 70 MB | Beneath a Steel Sky added, started from the launcher with its voices, saved and quit from the global menu, loaded at the next start (`tests/run/games/scummvm.mjs`); a gamepad's stick moves the pointer | In the game the pointer is locked and counted by its movements, as SDL does on Wayland |
| SDL Sopwith | 5.5 MB, no data | Built with no change to anything; flies, quits with `q`. Its title screen as on Linux | - |
| SDL 3's snake | 5.6 MB, no data | Built with no change; runs and turns. Its joystick handling is not in this release of the example | Before the swap waited for the commits, its window went blank on a loaded machine |
| vkcube | 0.7 MB | Draws as on Linux | Needs `vkGetInstanceProcAddr` to answer `vkGetDeviceProcAddr` |
| SuperTuxKart | 30 MB (7 MB compressed), data 710 MB in 5,249 files, fetched as they are opened (`--lazy`) | Menu drawn; a race on its smallest track with the keys held and sound heard (`tests/run/games/supertuxkart.mjs`), looking as under Weston; 75 draws and 3 round trips a frame, and none for a question | 4 to 6 frames a second on software WebGL (llvmpipe on Linux: about 12), the time in the card's own drawing; the game's clock runs slow at that rate |
| vkQuake | 6.9 MB, data 195 MB | Stops at start: `vkCreateBufferView failed` | The Vulkan library has no texel buffers and no arrays of descriptors |

A hidden tab gets no frame callbacks; a program that draws on its own clock, as SDL does after its swap times out, goes on.
## GTK programs

`libs/mousepad.sh`, `programs/gnome-calculator.sh` and `programs/baobab.sh` build them (`fetch wasm dist`, with `W` set);
`programs/gtk-data.sh` writes the data a GTK program reads and `programs/gtk-env.sh` names where. The steps in
`tests/run/steps/mousepad.json` and `gnome-calculator.json` drive them; the calculator's needs `open.mjs --session`, the
page's D-Bus session, which says light or dark.

| Program | Program file (gzipped) | What works | What differs from Linux |
|---|---|---|---|
| Mousepad 0.6.1 | 88 MB (28 MB), data 14 MB | type, copy, paste, menu, Save As, open, resize, quit | the window has a title bar (Weston's kiosk shell draws none); the file dialog is drawn wider than 800 pixels |
| GNOME Calculator 46.3 | 52 MB (12 MB), data 20 MB; first picture 3 to 5 s at a first start, 2.4 to 2.9 s at a second (4 cores, software drawing) | Adwaita's style, modes, menu, history, preferences kept to the next visit, light and dark by the browser's setting, maximize, resize, quit | it opens in its own small size, as on a GNOME desktop, where Weston's kiosk shell stretches the twin over the output; currency rates need the site's network grant, which the run in a tab here has not |
| Baobab 46.0 | 54 MB (13 MB), of which the SVG reader is 16 MB (4 MB); data 20 MB | the list of places, a folder scanned in threads, the rings chart and its two icons (SVG inside the program's resources), quit | the files' modification times read as unknown where the site's files carry none |

Pictures: [calculator on Linux](../docs/pictures/gnome-calculator-linux.png), [in a tab](../docs/pictures/gnome-calculator-tab.png),
[dark](../docs/pictures/gnome-calculator-tab-dark.png); [Baobab on Linux](../docs/pictures/baobab-linux.png),
[in a tab](../docs/pictures/baobab-tab.png).

`programs/gnome-calculator.sh` passes `-Dlibpath` for libmpc and MPFR, which the program looks for by file, and links GMP
after them.
