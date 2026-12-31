# Measures

Headless Chromium on a shared 4-core machine with no graphics card, so WebGL runs on the processor. Each number is the median in
milliseconds of one upload followed by a one-pixel read that waits for it. `node tests/render/measure.ts` prints them.

## Into a texture

| Upload, 1920x1080 RGBA8 canvas | SwiftShader | llvmpipe |
|---|---|---|
| Whole frame, `texSubImage2D` straight from a view of a shared `WebAssembly.Memory` | 1.5 to 1.7 | 2.8 |
| Whole frame, copied into a plain array first | 2.1 to 2.2 | 3.3 |
| 200x40 piece, straight (`UNPACK_ROW_LENGTH`) | 0.07 to 0.12 | 0.11 |
| 200x40 piece, rows copied first | 0.07 to 0.12 | 0.11 |
| `texImage2D` of a bitmap from another `OffscreenCanvas` | 2.0 to 2.3 | 1.2 to 2.0 |
| `texSubImage2D` of that bitmap into a texture that stays | 1.9 to 2.2 | 2.2 |

Taken from these:
- A view of shared memory is accepted as it is, so the renderer uploads from the program's memory with no copy.
- `texImage2D` needs a texture that `texStorage2D` did not make; a bitmap goes in with `texSubImage2D` where one did.

## One picture over the whole canvas

| 1920x1080, one opaque picture | SwiftShader | llvmpipe |
|---|---|---|
| A textured rectangle | 10.4 | 17.7 |
| `blitFramebuffer`, which runs no shader | 17.6 | 14.6 |

One window that fills the canvas with an opaque picture is one rectangle, with nothing cleared and nothing blended under it. A copy
that skips the shader is not quicker on both renderers and cannot exchange red and blue, so the renderer has no second path for it.

## The renderer

A 1920x1080 XRGB window whose whole content changes, upload and drawing, on SwiftShader:

| Shader | ms a frame |
|---|---|
| One program that chooses the channel order with branches and samples with `texture` | 18 to 24 |
| A program for each channel order, `texelFetch` where each canvas pixel is one texel | 9 to 12 |

| Change | Drawn |
|---|---|
| Nothing | nothing: no frame is asked for |
| A commit with no damage | nothing; one frame tick, for the program's frame callback |
| 200x40 pixels of a window | one rectangle of 8000 pixels, 32000 bytes uploaded |
| New pixels in a window that another covers | nothing; the upload only |
| The whole of the one window | one rectangle, 8294400 bytes uploaded, no other copy of the pixels |

## The page while a program runs

`node tests/run/bench.mjs <anim.wasm> -- [--scroll|--free] [--stats]` (Chromium with SwiftShader, 1920x1080, 5 s). The display Worker's
time is what it spends in the programs' messages and in its frame; the rest of the time it sleeps. On a machine with no card the upload
waits for the drawing before it, so the time of a changed window is that of this renderer, not of a card.

| Program | Frames in 5 s | Display Worker a frame | What it sends and receives |
|---|---|---|---|
| A still window (`shm`) | none | none: no message, no frame, no processor time | - |
| A moving 100x100 square | 140 to 270 | 0.2 to 0.7 ms | 1 message in; `taken`, `release`, frame done out |
| A terminal scrolling the whole window | 100 to 115 | 9 to 18 ms, 7 to 14 of them the upload | the same |
| The same, committing whenever a buffer is free | 90 to 130 | 9 to 21 ms | the same, without the frame done |

Nothing is copied in the display Worker but the upload (no `set` or `slice` of more than 64 KiB). Each message out wakes the kernel's
Worker; `taken` and `release` leave in one task, the frame done a frame later.

## One upload a frame

A surface that commits twice before a frame is drawn has only the newest content read, when the frame is drawn, and its buffer
goes back at once when a newer one takes its place (`render/hold.ts`). Before, a program that drew faster than the screen was
uploaded at every commit: 135 uploads for 89 frames, now 113 for 102. A surface that commits once a frame is read at its commit, as before.

## Keeping the last frame

`preserveDrawingBuffer`, 1920x1080, 100 frames, processor time of all the browser's processes a frame:

| | Kept | Not kept |
|---|---|---|
| The whole window changes | 14 ms | 16 ms |
| 200x40 pixels change | 3 ms | 11 ms |

The renderer keeps it and draws only what changed: not keeping it means drawing all of it at every change.

## Memory

`node tests/run/memory.mjs <anim.wasm> -- --scroll`: the proportional set size of the browser's processes after a collection.

| 1920x1080 | Renderer process | Graphics process |
|---|---|---|
| The page before a program | 89 MB | 49 MB |
| With its window | 169 MB | 121 MB |
| After it ended (the same after a second and a third start) | 158 MB | 124 MB |

What stays is the display (its Worker, its canvas and the browser's warm state); nothing grows with each start. A window holds
one texture of its size (8 MB at 1920x1080) and the program's own buffers; when a program ends the display closes its socket
and drops every view of its memory.

## The page's size

`node packaging/pack.mjs`, what the page loads before a program starts, without the Worker runtimes:

| | gzip | brotli |
|---|---|---|
| One file | 1.26 MB | 1.10 MB |
| Split: the shim's shell and compressors wait until they are asked for | 0.36 MB | 0.31 MB |

The kernel's Worker (`orivon-shim-worker-wasix.js`) is 0.46 MB in gzip more; `orivon-shim-worker.js`, 5.8 MB in gzip, is not
loaded by a page that starts a WebAssembly program. The display Worker is 75 kB in gzip, and `naga.wasm`, 258 kB, translates Vulkan shaders.

## The first window

`node tests/run/first.mjs <program.wasm> --files <folder> --env ...`: the time from `spawn` to the program's connection to the
display and to its first picture, for a first start in a page and for a second one, which finds the program fetched and
rewritten. A GTK 3 window (empty box, one Pango layout, the plugin's fonts and the keyboard data), loaded 4-core machine,
program served from this computer:

| Program | First start | Second start |
|---|---|---|
| Linked with shared memory (66 MB, 28 MB without debug sections, 67 MB after the host's arena rewrite) | 8.1 to 11.1 s | 1.0 to 1.8 s |
| Linked without it (the `shm_open` fallback left out of GTK, `libs/patches/gtk3/`) | 3.6 s | 1.3 s |

A program that only refers to `shm_open`, `sem_open` or `shmat` is given shared memory for all of its code by the program
host: at its first start the host rewrites every memory access in JavaScript (5.8 s for this one) and the code grows 2.4 times.
A program that keeps such a fallback should compile it out where the headers name `memfd_create`; the other way is to
publish it already rewritten, which costs its size on the wire.

## The program's size

The plugin serves a program without its `.debug_*` sections: the GTK 3 program above goes from 66.5 MB to 27.9 MB
(6.9 MB in gzip).

## What nobody sees

While another tab is in front, the page is scrolled out of sight, or a window is wholly under opaque ones: nothing is uploaded or
drawn for it, no frame callback is answered, its toplevel is told it is `suspended` (xdg-shell 6), a buffer its program waits for
is read and given back once a second, and `eglSwapBuffers` and `vkAcquireNextImageKHR` take up to a second (they wake at once
when the window is seen). `node tests/run/hidden.mjs <program.wasm>` measures it in a headed Chromium under Xvfb.

Processor time of every process of the browser in 10 s, headed Chromium on SwiftShader, 800x600, on a shared 4-core machine
with a load of 8 to 40, so only the large differences mean something. "Back" is from showing the page again to the first drawing.

| Program | Seen | Another tab | Back | Scrolled away | Back |
|---|---|---|---|---|---|
| `clients/anim` (shared memory, waits for frames) | 4690 ms | 20 ms | 23 ms | 40 ms | 154 ms |
| SDL 2 `testsprite2 --vsync` | 14480 ms | 370 ms | 18 ms | 390 ms | 46 ms |
| SDL 2 `testsprite2` | 16130 ms | 190 ms | 29 ms | 290 ms | 98 ms |
| SDL 3 `testsprite --vsync 1` | 5180 ms | 110 ms | 18 ms | 130 ms | 166 ms |
| Chocolate Doom, Freedoom, first map | 7500 ms | 1210 ms | 29 ms | 1210 ms | 204 ms |
| mpv `--vo=wlshm`, a 640x360 clip in a loop | 7010 ms | 1410 ms | 35 ms | 5950 ms | 202 ms |

Seen again, none of them had anything uploaded or drawn while away (SDL 2 `--vsync`: one frame a second read before frames of a
graphics decoder were left unread too). The GL programs drew one frame a second. Doom goes on with its game and mixes its sound (its music alone, made note by note, can take most of a core on a busy machine, seen or hidden; with `-nosound` no thread of a hidden tab takes more than 1%);
mpv goes on decoding, which is its own work (in a background tab the browser also gives it less of a loaded processor).

Video is decoded and scaled by WebAssembly, without the hand-written processor code of a Linux build, so a large video
costs more processor time: `mpv --vo=wlshm` with a 1080p clip of 15 s left out 0 and 19 of its 750 pictures on a quiet
4-core machine and 126 with six busy loops beside it, where the Linux mpv 0.37 left out none either way.

`mpv --vo=gpu` with a 1080p clip of 15 s (450 pictures) and no graphics card keeps time with its sound and leaves out about 355
pictures, where the Linux mpv 0.37 on llvmpipe leaves out 300: over half of the computer goes to the card's work done in software,
a fifth to decoding. `--profile=fast`, which leaves out mpv's costly scalers, left out 9; `--vo=wlshm` 4 to 7 in all.

## Shared memory

A program pays for the arena only when it takes it: the module is written again with every memory access asking which memory
its address is in. In the build with fork that is at the first shared mapping or `shmat`, or before the first thread of a
program that names `shm_open`, `sem_open` or `shmat`, since a thread that runs cannot be moved. Node 24, 4-core machine under
load, the medians of compiling one program of GLib, GIO, Cairo and HarfBuzz (10.5 MB with asyncify, no debug information):

| | ms |
|---|---|
| Ready to start, without the arena | 245 to 310 |
| Ready to start, with it | about 900 |
| The rewriting alone, arrays of numbers for each instruction | 1700 |
| The rewriting alone, written straight into the output (same bytes) | 410 to 550 |

The rewritten code is 2.6 times as long. `libpulse` asks for POSIX shared memory only where `memfd` is off, and the
libraries of `libs/` other than it name none of the three.

## A GTK program's first window

`node tests/run/first.mjs app.wasm --files <what the plugin serves> --env ...`, headless Chromium on a shared 4-core machine
(its load told with each number), GTK 3 with the arena taken by use, the program served from this computer without
debug information. `tests/gtk/served.mjs` lays out what the plugin serves (keyboard, schemas, icons, fonts with their cache).

| Program (size served) | Load 2 to 6: first, second | Load 10 to 13: first, second |
|---|---|---|
| `tests/gtk/hello.sh 3`: a label, an entry, a button (27 MB) | 2.8 s, 1.05 s | 5.1 s, 1.6 to 1.9 s |
| gtk3-demo (29 MB) | 3.7 s, 1.5 s | 5.9 s, 2.6 s |
| gtk3-widget-factory (27 MB) | 5.2 s, 2.5 s | 7.8 s, 3.0 s |

Without fontconfig's cache of the fonts the hello program takes 0.4 s longer at its first start.

With every meson library of the chain built as a release (GLib, Pango, Cairo, HarfBuzz and GTK) the hello program is
25.5 MB (5.3 MB in brotli) against 26.6 MB, and at load 20 its first window takes 4.1 to 4.8 s the first time and 1.4 to
1.9 s the second, the same as the earlier build measured beside it: the libraries' own optimisation is not what a start
waits for.

Before, the same kind of window took 11 to 12 s. Of the 26.6 MB of the hello program 21 MB is code, about half of it what
asyncify adds for `fork()` (11.9 MB before it): GTK's own 3.2 MB, HarfBuzz 1.9, Cairo 1.1, GIO 1.0, then libjpeg, pixman
and FreeType; of the 4.9 MB of data, GTK's compiled-in theme and icons are 2.3. In brotli the program is 5.3 MB.

## Data folders with thousands of files

A stand-in program that opens and reads, one after the other, the files a start of the Linux program opens (traced with
`strace`), against a server at 50 Mbit/s and 20 ms, headless Chromium with a disk cache. It shows the cost of the files
alone, not of the program's own start. GIMP 2.10's data and icons (4,731 files served one by one, 456 opened, 21 MB) and
SuperTuxKart 1.4 with one track (3,594 files, 765 opened, 70 MB). Without packs neither fits a site: a manifest of about
531 KB and 407 KB where 278,400 bytes is the most.

| | First visit | Requests | MiB sent | Files of the site | Second visit |
|---|---|---|---|---|---|
| GIMP, a file each | 17.7 s | 462 | 35.4 | 4,731 | 4.2 s, no data asked |
| GIMP, packs | 10.3 s | 19 | 52.4 | 32 | 3.5 s, no data asked |
| GIMP, packs and a recorded list | 6.7 s | 16 | 35.3 | 32 | 3.3 s, no data asked |
| SuperTuxKart, a file each | 32.5 s | 759 | 81.4 | 3,594 | 5.4 s, no data asked |
| SuperTuxKart, packs | 28.7 s | 71 | 147.1 | 450 | 5.0 s, no data asked |
| SuperTuxKart, packs and a recorded list | 15.9 s | 63 | 87.6 | 450 | 4.6 s, no data asked |

Without a recorded list a start brings whole packs that hold files it does not read, so on a slower line a first visit
can take longer than one file each: `orivon-sdk linux record` puts what a start reads in the first packs. Packs of 2 or 4
MiB sent about 10 to 14 percent less without a list, for up to 40 more files of the site. Sent bytes include the page's
script (13 MiB, unminified in this measurement) and `app.json` (1.0 to 1.4 MB, uncompressed).
