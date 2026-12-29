# Probes of the clipboard, drag and drop and the person's files

| File | What it does |
|---|---|
| `data.c` | Copy and paste and the primary selection between two connections; the errors of sources and offers. The `obs` lines on Linux and in a tab are compared |
| `dnd.c` | A drag from a window onto itself or onto a second window, one scenario a digit key; `obs` lines compared with Weston |
| `drop.c` | Files dropped from the computer: types, addresses, contents; saved over by truncation, rename, mmap and append by the file's name. The files are then read on the computer |
| `page.c` | The browser's clipboard and a program's: Ctrl+1..7 copies a sample, Ctrl+V prints what the selection holds |
| `run.sh` | Builds all four and runs them |
| `x/` | An X program and a Wayland program in one tab: the clipboard between them and the page (`build.sh wasm <out>`; `xbridge.wasm` run with `wlside.wasm` in its files and as its argument) |
| `gtk/` | GTK 3 copying and reading back text, a picture, addresses and HTML, and middle click (`build.sh linux|wasm <out>`) |
| `qt/` | `QFileDialog`'s open and save calls, a project for `orivon-sdk build`: the open call reaches the computer's picker |
| `sdl/` | `SDL_ShowOpenFileDialog` and what its callback is told |
| `found/` | The smallest programs for faults seen in other parts |
