# How far each program comes

Written by `node tests/run/matrix.mjs`, which says what its columns are asked from. "-" is not asked: nothing to run it with.
Built from the recipes by `tests/run/build-all.sh` and `collect.sh`. Sizes are of the program's WebAssembly, the first window is
from the start of the program, the processor time is the whole browser's while nothing is asked of the program, in percent of one
core; a busy machine makes all three larger.

| Group | Program | Built | Linux | Starts in a tab | Window | Takes input | As on Linux | Ends | MB | First window s | Idle % | What differs or stops it |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| clients | shm | yes | yes | yes | yes | - | yes | - | 0.2 | 0.6 | 1.7 |  |
| clients | input | yes | yes | yes | yes | yes | yes | - | 0.2 | 0.5 | 1.3 |  |
| clients | popup | yes | yes | yes | yes | yes | yes | - | 0.2 | 0.4 | 1 |  |
| weston | simple-shm | yes | yes | yes | yes | - | - | - | 0.2 | 0.5 | - | it moves: the two pictures are for the eye |
| weston | foot | yes | yes | yes | yes | yes | no | yes | 5.2 | 1.2 | - | first: 3 areas differ, the largest 96 pixels at 395,290 to 403,309; typed: 3 areas differ, the largest 96 pixels at 395,290 to 403,309 |
| media | mpv | yes | yes | yes | yes | - | yes | - | 34.0 | 3.5 | 1 |  |
| media | mpv --vo=gpu, 1280x720 with sound | yes | no | yes | yes | - | - | - | 34.0 | 4.2 | - | Linux: drew nothing |
| gl | es2gears | yes | yes | yes | yes | - | - | - | 0.4 | 0.6 | - | it moves: the two pictures are for the eye |
| gl | glmark2 | yes | - | yes | yes | - | - | - | 2.5 | 1.1 | - |  |
| x11 | xterm | yes | yes | yes | yes | yes | no | yes | 0.1 | 4.1 | - | termdemo prints 132x45 in the tab, 80x30 on Linux: there the window manager sizes the window after the program in it has started (first: 2 areas differ, the largest 75 pixels at 310,4 to 342,14; typed |
| x11 | xcalc | yes | yes | yes | yes | yes | no | yes | 0.1 | 2.6 | - | Linux draws its pointer over a key and lights that key (first: 2 areas differ, the largest 884 pixels at 482,278 to 628,317; typed: 2 areas differ, the largest 884 pixels at 482,278 to 628,317) |
| x11 | xclock | yes | yes | yes | yes | - | - | - | 0.1 | 4.4 | - | it moves: the two pictures are for the eye |
| x11 | xeyes | yes | yes | yes | yes | yes | no | - | 0.1 | 3.7 | 1 | the eyes follow a pointer that stands elsewhere at the start, and Linux draws it (first: 1 areas differ, the largest 235 pixels at 501,302 to 517,329; typed: 5 areas differ, the largest 5040 pixels at |
| gtk | gtk3-demo | yes | yes | yes | yes | - | no | - | 27.4 | 6.5 | 1.3 | first: 65 areas differ, the largest 49423 pixels at 0,0 to 799,599 |
| gtk | gtk3-widget-factory | yes | yes | yes | yes | - | - | - | 25.5 | 6.1 | - | it moves: the two pictures are for the eye |
| gtk | Mousepad | yes | yes | yes | yes | yes | no | yes | 29.9 | 5.8 | - | first: 8 areas differ, the largest 28474 pixels at 0,1 to 799,82; typed: 3 areas differ, the largest 30049 pixels at 0,1 to 799,78; pasted: 2 areas differ, the largest 31444 pixels at 0,1 to 799,82; s |
| gtk | gtk4-demo | yes | yes | yes | yes | - | no | - | 37.9 | 11.2 | 3 | first: 77 areas differ, the largest 72854 pixels at 0,0 to 799,127 |
| gtk | gtk4-widget-factory | yes | yes | yes | yes | - | - | - | 32.1 | 13.1 | - | it moves: the two pictures are for the eye |
| gtk | GNOME Calculator | yes | yes | yes | yes | yes | no | yes | 46.1 | 14.0 | - | first: 19 areas differ, the largest 329449 pixels at 0,0 to 799,599; modes: 34 areas differ, the largest 329741 pixels at 0,0 to 799,599; maximized: 26 areas differ, the largest 321596 pixels at 0,0 t |
| qt | Qt widgets gallery | yes | - | yes | yes | - | - | - | 48.6 | 4.1 | 0.7 |  |
| qt | Qt Quick example | no | - | - | - | - | - | - | - | - | - |  |
| qt | FeatherPad | yes | yes | yes | yes | - | - | - | 55.2 | 3.3 | - | it moves: the two pictures are for the eye |
| qt | qBittorrent | no | - | - | - | - | - | - | - | - | - |  |
| sdl | testsprite2 | yes | yes | yes | yes | - | - | yes | 4.2 | 0.9 | - | it moves: the two pictures are for the eye |
| sdl | testsprite | yes | yes | yes | yes | - | - | yes | 5.5 | 0.9 | - | it moves: the two pictures are for the eye |
| sdl | testwm | yes | yes | yes | yes | - | - | yes | 5.5 | 1.0 | - | it moves: the two pictures are for the eye |
| sdl | testgles2 | yes | yes | yes | yes | - | - | yes | 5.5 | 1.3 | - | it moves: the two pictures are for the eye |
| sdl | ScummVM | yes | - | yes | yes | - | - | no | 22.5 | 3.4 | - |  |
| sdl | Chocolate Doom | yes | yes | yes | yes | - | - | yes | 5.7 | 3.6 | - | it moves: the two pictures are for the eye |
| sdl | SuperTuxKart | yes | - | yes | yes | yes | - | - | 55.9 | - | - | supertuxkart: 4.7 frames a second while driving; supertuxkart: all held |
| vulkan | vkcube | yes | yes | yes | yes | - | - | - | 0.8 | 0.7 | - | it moves: the two pictures are for the eye |
| vulkan | vkQuake | yes | yes | yes | yes | - | - | yes | 6.6 | 3.1 | - | it moves: the two pictures are for the eye |

## The run of this table

The run writes a picture of the tab for each program. The
judge fails a program that does nothing: one that only sleeps gets no "yes" in any column. Not built here: the Qt Quick
example (qtdeclarative) and qBittorrent (its build asks for Qt's SQL module, which `libs/qt-common.sh` leaves out).
ScummVM ends by Ctrl+Q only at some moments of its opening.

## Qt 6.8 in a tab, by hand

Built by `programs/qt.sh`, `programs/pentobi.sh` and `programs/qbittorrent.sh`, run by `tests/run/open.mjs` on a 4-core
machine with headless Chromium. "Window" is the time from the start of the program to its first picture, in a browser that
has not run it and again in the same page (`tests/qt/start.mjs`, load about 3). "Sent" is the program and its files at
brotli level 9, gzip in brackets.

| Program | Size | Sent | Window, first and again | Processor when still | As on Linux |
|---|---|---|---|---|---|
| Widgets gallery | 49 MB | 8 MB (11) | 2.3 s, 1.0 s | 3 % of a core | the same but for the pointer |
| FeatherPad 1.6.4 | 56 MB | 9 MB (12) | 2.3 s, 0.9 s | 8 % (the text cursor blinks) | the same but for the pointer |
| qBittorrent 5.1.2, its window | 98 MB | 20 MB (25) | 4.6 s, 2.4 s | 6 % | the same but for the pointer and, with no network, the connection icon |
| Qt Quick Controls gallery, OpenGL | 83 MB | 13 MB (18) | 4.0 s, 1.6 s | 5 % | text hinting follows the fonts' settings |
| Pentobi 27.1, OpenGL | 93 MB | 14 MB (20) | 5.0 s, 2.5 s | 5 % | the computer's first move is its own |

FeatherPad in the tab, by `tests/qt/steps/featherpad.json`: typing, select all, copy to the browser and paste from it,
saving under `/tmp` through the dialog, the File menu, the Open dialog, resizing, quitting; the same steps on Linux give
the same pictures but for the pointer (the Open dialog lists what each `/tmp` holds). A file the page serves cannot be
written, so saving over it says it cannot be saved. Dead keys are composed by the browser and typed as the finished
character; a program that composes keys itself is also served X11's Compose tables (`XLOCALEDIR`).

qBittorrent with a network (`tests/qt/torrent.mjs`): two pages, each with its window, move a torrent of 5 MB from one to
the other through the run's relay (`tests/run/net/`), 3.4 MB/s from the file appearing to its being whole. With no network
the site's torrent stays "Stalled" and the connection icon is red; nothing else says so.
By DHT alone (`tests/run/net/dht.mjs`: no tracker, one bootstrap node on this computer, by address or by name) the same
file moves between two pages and between a page and a libtorrent on Linux, both ways, with the sum equal: the peer is
asked for tens of milliseconds after the first query to the bootstrap node, and a page with a Linux seed or fetcher is
whole 3 to 20 s after its start, two pages 30 s. A built-in `orivon.net` was not run here.

Pentobi's first move (`tests/run/pentobi-move.mjs`): a piece is picked, walked with the arrow keys and played. A key
pressed while the piece still glides is not taken; on a loaded computer the click that picks it can be lost.

The build needs `libs/qttools.sh linux`, `openssl.sh`, `libtorrent.sh`, `hunspell.sh`; a Qt built without its SQL module
or TLS gets both from `libs/qtextra.sh`. An OpenGL program is linked with the graphics library of the display that shows
it: one linked before the library's ring gained its error words draws only its clear colour under this display.

## GIMP 3.0.4, by hand

`programs/gimp.sh fetch linux wasm data` builds it (GTK 3 and the libraries of `libs/`); `tests/run/steps/gimp.json` drives it on
Linux (`programs/gimp/linux.sh`) and `programs/gimp/tab-steps.py` makes the tab's steps from it. It opens a PNG, paints, adds a
layer, opens a filter, types text, copies to and pastes from the page, saves XCF, exports PNG and opens the export again;
`tests/run/steps/gimp-formats.json` does the last two for JPEG, TIFF and WebP.

| Program | Size (gzip) | First window | Processor when still | A brush move to the next picture | Memory with a 4000x3000 picture |
|---|---|---|---|---|---|
| GIMP, `gimp.wasm` 61 MB (15 MB), plug-ins 42 MB (10 MB), data 20 MB (13 MB gzipped with its settings) | 38 MB | 10 s cold, 6 s warm, from a server on the same machine | 1.4 % of a core, no frames | 22 ms median, 29 ms worst of 20 | renderer 1.8 GB |

What differs from Linux: the window opens at its own size, not the whole output; no emoji font; the splash picture is empty;
no plug-ins but the PNG, JPEG, TIFF and WebP readers and writers; no PDF, help, Python or Script-Fu; babl and GEGL run without SIMD
paths.

In Orivon (`tests/orivon/e2e-gimp.test.ts`) a PNG picked from the computer is painted
on, saved over with File > Overwrite and found so at the next visit, with `pluginrc` kept in the site's files. The page is the
test's `picked-start.ts`: GIMP's own Open dialog shows the site's files, not the computer's. The first window came 20 s after
the pick on a first visit and 14 s on the next (the picture 24 s and 18 s), on a busy 4-core machine with SwiftShader. A site
holds about 2,500 files, so MyPaint's brushes and the Legacy icon theme are left out. With a 4000x3000 PNG the largest
renderer in plain Chromium reached 2.4 GB.

## Quirks of the released programs

Quirks met: the menu bar stays active after one Escape, as GTK does. GNOME Calculator logs the assertion
`history_view_set_serializer: self != NULL` when its number format changes, as the same release does on Linux: it connects
the signal before it makes the history view.
`qt.sh` builds the Qt programs of `tests/qt/` (widgets gallery, Qt Quick scene, FeatherPad) and `qbittorrent.sh`
qBittorrent, against the Qt of `libs/`. Both leave the program as built: rewritten for the host, qBittorrent passes the
64 MiB a file a browser takes. A site's build rewrites it (`wasix-runnable.mjs` of `orivon-shim`) where it may.

## Damaged picture metadata

A `fork` build has C++ exceptions, so a library that reports a bad file by one (Exiv2 under gexiv2) reports it as on Linux.
Built with `-fignore-exceptions` it ends the program instead: GIMP's PNG plug-in was lost on a broken XMP or Exif block.
`tests/probes/programs/desk/metadata.sh` reads such files through gexiv2 here and on Linux and compares.
