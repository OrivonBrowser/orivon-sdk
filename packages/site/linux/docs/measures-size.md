# Size and start

A shared 4-core machine that was busy while these were taken (load 10 to 15), headless Chromium 159.

## A program's file, by what is in it

| Program | As built | Without debug information and names | What made it large |
|---|---|---|---|
| foot 1.16.2 (fork) | 6.98 MB | 4.16 MB | built `-O0 -g`, meson's default for the project; 39% debug sections |
| foot, built `-O2` | 3.88 MB | 3.84 MB | code 3.34 MB, data 0.48 MB; served rewritten ahead: 3.96 MB, brotli 0.97, gzip 1.28 |
| the same without asyncify | 2.81 MB | 2.66 MB | fork costs 1.18 MB: code 2.16 MB against 3.34 MB |
| Chocolate Doom 3.1.1 (fork) | 4.88 MB | 4.63 MB | code 3.83 MB; served 4.85 MB, brotli 1.06 |
| `gio` of GLib (debug build) | 11.8 MB | 6.27 MB | 46% debug sections |

`wasm-opt -Os` after asyncify takes 2% more off foot and triples the link's time: not done.

## Click to foot's window, 20 Mbit/s with 40 ms round trips

The test page (`tests/run/page/harness.ts`) packed as the package packs its own, one browser, then a reload.

| Served | First visit | Second visit |
|---|---|---|
| 6.98 MB `-O0` program, nothing compressed | 11.7 s | 9.6 s |
| 3.96 MB, nothing compressed | 8.8 s | 4.1 s |
| 3.96 MB, the page takes the gzip copy | 7.6 s | 4.2 s |
| 3.96 MB, the server sends brotli | 6.3 s | 4.1 s |

Compiling is 40 to 120 ms of it. The browser at hand unpacks gzip in a page and not brotli, so brotli is for a server that
sends it with `Content-Encoding`. A second visit takes nothing from the line; what is left of it is the program's own start.

## The page itself

The page's script is 3.25 MB (brotli 1.1 MB): the shim's shell (1.35 MB) and brotli engine (0.4 MB) come in with
`node:child_process`, and a page that starts one program uses neither.
