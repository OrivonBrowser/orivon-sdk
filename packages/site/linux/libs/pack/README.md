# libs/pack: the files that are downloaded

Every download of a Linux program's build is built from source by one script, into one folder with its `SHA256SUMS`:

```sh
ORIVON_B=<checkout of the C library> SHIM=<checkout of orivon-shim> bash libs/pack/build.sh <out>   # or: ... <out> gtk4 qt6; ORIVON_LIBS_KINDS=eh builds one kind
node libs/pack/downloads.mjs <out> <release address>          # downloads.json
node ../../../scripts/check-linux-sizes.ts --write            # the sizes docs/ gives
```

The two kinds have a prefix each, so `build.sh` builds `eh` beside `fork`, and the kit beside both; `eh` waits for `base` of `fork`.
`ORIVON_LIBS_KINDS=eh` (or `fork`) builds the archives of one kind alone, so that each kind may have a computer of its own.

`<out>` is what is published: the compiler kit, the library archives, the runtime archive and the sources of the LGPL and GPL libraries. The package pins their sums and holds their address (`--from`, else the
folder itself). The work is done under `/tmp/orivon-libs-build`; `<out>/times.txt` says how long each part took and `<out>/paths.txt`
which files of an archive still name a folder of a build (the run then fails). The computer needs what a Linux build of the libraries needs: gcc, meson,
ninja, cmake, pkg-config, wayland-scanner, `glib-compile-schemas`, `xkbcli`, gperf, xz, bison, sassc (GTK 4), rsync (the C library), `gdk-pixbuf-pixdata` (GTK 3; `libgdk-pixbuf2.0-bin`), and the
headers of libxml2 (`libxml2-dev`), `tclsh` (SQLite); the `runtime` part also `rsvg-convert`, `gtk4-encode-symbolic-svg` (`libgtk-4-bin`), `gtk-update-icon-cache`, the DejaVu fonts, `xkb-data`, `libx11-data` and cargo.

A set (`../../tool/sets.js`) is what some recipes of `libs/` install into one prefix over the sets it needs; `pack.mjs` takes the files that changed
between two lists of `sums.sh`.

| Set | Recipes, in order |
|---|---|
| `base` | `all.sh`, before any other set |
| `icu` | `icu.sh`, which builds ICU for this computer first |
| `gl` | `gpu/gl/build.sh`, then `libepoxy.sh` again, so that `epoxy.pc` requires EGL |
| `libgl` | `gl4es.sh`, `glu.sh`, then `freeglut.sh` (GLUT, which needs no more than `-lglut` on the link line), over the `gl` prefix |
| `vulkan` | `vulkan-headers.sh`, then `gpu/vk/build.sh` |
| `x11` | `x11-all.sh` without the X programs, `motif.sh`, `xwayland.sh`, `x11-merge.sh` |
| `sdl3` | `pulse.sh wasm`, `sdl3.sh wasm` (after `libgl`: desktop OpenGL takes its headers) |
| `sdl2` | `pulse.sh wasm`, `sdl2.sh wasm` (after `libgl`), then SDL_image, SDL_ttf, SDL_mixer and SDL_net |
| `gtk3` | `librsvg.sh fetch wasm`, `gtk3.sh fetch wasm` |
| `gtk4` | `librsvg.sh fetch wasm`, `gtk4.sh fetch wasm` |
| `qt6` | `openssl.sh wasm`, then `qtbase.sh`, `qtshadertools.sh` (`linux`, then `wasm`, which adds only the CMake package of `qt_add_shaders`), `qtsvg.sh`, `qtimageformats.sh` (`wasm` alone), `qtdeclarative.sh`, `qtwayland.sh`, each `linux` then `wasm`, and `qttools.sh linux`; before the second list, `bin`, `libexec`, `mkspecs`, `metatypes`, `modules` and `lib/cmake` of this computer's Qt are copied to `<deps>/eh/host/linux-x64`, and `bin/qmake` is pointed there |

SDL leaves out what its CMake does not find, so `sdl2.sh` and `sdl3.sh` read its configured header (`../sdl-configured.sh`)
and stop without desktop OpenGL, OpenGL ES, Wayland, PulseAudio or, in the fork build, Vulkan.

## runtime and sources

`orivon-linux-runtime.tar.xz` and `orivon-linux-runtime-x11.tar.xz` (`runtime.sh`, the fork build) hold what a site or a build is given and is too large for npm:

| Folder or file | What |
|---|---|
| `fonts/` | DejaVu Sans and Sans Mono, `fonts.conf`, and fontconfig's cache of them |
| `gtk/` | The keymap, settings schemas, icons and file types a GTK program reads |
| `xkb/`, `locale/` | Keyboard data and Compose tables |
| `x11/xkm/` | Keymaps compiled ahead: run `tests/xwm/keymaps.sh <deps>/fork <folder>` once before `runtime`, which stops without them |
| `x11/` | The X server and what it starts from, in the second archive; a site gets it only when its program speaks X11 |
| `naga.wasm` | The shader translator of Vulkan programs |
| `licenses/` | Every licence text, and `COMPONENTS.md` |

`orivon-linux-sources-<set>.tar` (`sources.mjs`) holds, for each set with a component under the LGPL or GPL, the pinned source
of each, our patches and its recipe. The archives are the same bytes from the same input: sorted names, one time, owner 0.

`libs/pack/check-paths.mjs` refuses an archive whose files name a folder of a computer that built them, and
`libs/pack/check-valid.mjs` one with a WebAssembly object no engine would compile; `build.sh` runs both and fails on a hit.

An archive holds `licenses/<set>/` with the licence texts of its sources, taken from the archive each recipe pins (`--sources` names a
folder that already holds them, `--recipes` another folder of recipes). It holds no program built for the web.
