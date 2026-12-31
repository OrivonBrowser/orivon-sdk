# Notices

| Part | Where from | Licence |
|---|---|---|
| `src/display/wire/gen/` (tables generated from the protocol XML) | wayland 1.24.0, (C) 2008-2012 Kristian Hogsberg and others | MIT |
| `src/display/wire/gen/` (the same) | wayland-protocols 1.45, the copyright holders named in each XML file | MIT |
| The X server's core fonts, in the downloaded runtime as `x11/share/fonts/`: Ubuntu's xfonts-base and xfonts-75dpi (`libs/xfonts.sh`) | X.Org and their authors (misc-fixed, Adobe, Bitstream and others) | Public domain and permissive notices, `x11/share/fonts/X11/licenses/` |
| xkeyboard-config's keyboard data, in the downloaded runtime as `xkb/` | The system's `xkb-data` (freedesktop.org) | MIT and X11 licences, `xkb/LICENSE.xkeyboard-config.txt` |
| X11's Compose tables, in the downloaded runtime as `locale/` | The system's `libx11-data` (X.Org) | MIT |
| DejaVu Sans and Sans Mono, in the downloaded runtime as `fonts/` | The system's `fonts-dejavu-core` (dejavu-fonts.github.io) | Bitstream Vera and DejaVu, `LICENSE.dejavu.txt` |
| `libs/pulse.sh`: libpulse, libpulse-simple, pactl, pacat (PulseAudio 16.1) | freedesktop.org, Ubuntu's archive of the original source | LGPL-2.1-or-later |
| `libs/pulse.sh`: alsa-lib 1.2.11 | alsa-project.org, Ubuntu's archive of the original source | LGPL-2.1-or-later |
| `libs/pulse.sh`: the PulseAudio plugin of alsa-plugins 1.2.12 | github.com/alsa-project/alsa-plugins | LGPL-2.1-or-later |
| `libs/pulse.sh`: libsndfile 1.2.2, built with no codec library | github.com/libsndfile/libsndfile | LGPL-2.1-or-later |
| tllist 1.1.0, fcft 3.1.8, foot 1.16.2 (built by `libs/`, from Ubuntu's archive of the releases), (C) Daniel Eklof | codeberg.org/dnkl | MIT |
| `gpu/gl/include/GLES2`, `GLES3`, `EGL`, `KHR` | Khronos headers | Apache-2.0, MIT and Khronos's licence, as each file says |
| `gpu/gl/include/wayland-egl-backend.h` | Wayland | MIT, its notice in the file |
| `gpu/gl/gen/`, `src/display/gl/gen/` | Written from Khronos's `gl.xml` | Apache-2.0 |
| `gpu/vk/naga` (the SPIR-V to WGSL translator, built into a `.wasm`): naga 31 and the crates it needs (`Cargo.lock`) | crates.io, part of wgpu | MIT or Apache-2.0; `unicode-width`, `rustc-hash`, `half`, `bytemuck`, `hashbrown`, `indexmap`, `petgraph`, `bit-set`, `spirv` and the rest MIT, Apache-2.0 or Zlib |
| Vulkan headers, compiled into `libvulkan.a` (`libs/vulkan-headers.sh`, not copied here) | Khronos Vulkan-Headers | Apache-2.0 or MIT |
| SDL 2.32.8, SDL 3.2.24 (`libs/sdl2.sh`, `libs/sdl3.sh`) | github.com/libsdl-org/SDL | zlib |
| SDL_image 2.8.8 (with stb) | github.com/libsdl-org/SDL_image | zlib; stb is MIT or public domain |
| SDL_mixer 2.8.1 (with stb_vorbis, minimp3, dr_flac, Timidity) | github.com/libsdl-org/SDL_mixer | zlib; the decoders are public domain, CC0 or MIT; its Timidity is Artistic or LGPL |
| SDL_ttf 2.24.0 | github.com/libsdl-org/SDL_ttf | zlib |
| SDL_net 2.2.0 | github.com/libsdl-org/SDL_net | zlib |
| Test programs only, never packaged: Chocolate Doom 3.1.1 with Freedoom's data; ScummVM 2.9.1 with Beneath a Steel Sky | github.com/chocolate-doom, github.com/scummvm, Ubuntu's archive | GPL-2.0 (Freedoom: BSD-3-Clause); GPL-3.0 (the game: freeware, its own terms) |
| xorgproto 2023.2, xtrans 1.4.0, xcb-proto 1.16.0 | X.Org, Ubuntu archive | MIT |
| libXau, libXdmcp, libxcb 1.15 and xcb-util (image, keysyms, renderutil, wm, cursor) | X.Org, Ubuntu archive | MIT |
| libX11 1.8.7, libXext, libXrender, libXfixes, libXdamage, libXcomposite, libXrandr, libXi, libXcursor, libXinerama, libXft | X.Org, Ubuntu archive | MIT |
| libICE, libSM, libXt, libXmu, libXpm, libXaw, libXtst, libxkbfile, libfontenc, libXfont2, libxcvt, libxshmfence, libdrm (headers for Xwayland) | X.Org and freedesktop.org, Ubuntu archive | MIT |
| xbitmaps 1.1.1 (bitmap headers) | X.Org, Ubuntu archive | MIT |
| libmd 1.1.0 | Ubuntu archive | BSD and ISC |
| ncurses 6.4 (terminfo) | Ubuntu archive | MIT |
| Xwayland 23.2.6; `libs/patches/xwayland` | X.Org, Ubuntu archive | MIT |
| `libs/patches/ffmpeg/swscale-wasm-simd128.patch` | changes to libswscale, and its new file `wasm_simd128.h` | LGPL-2.1-or-later, as libswscale |
| `libs/patches/libxcb` | libxcb 1.16, as Ubuntu carries it | MIT |
| `libs/patches/ffmpeg/swscale-wasm-simd128.patch` | changes to libswscale, and its new file `wasm_simd128.h` | LGPL-2.1-or-later, as libswscale |
| xkbcomp, xeyes, xclock, xcalc, xlogo, rendercheck, x11perf | X.Org, Ubuntu archive | MIT |
| xterm 390; `libs/patches/xterm` | invisible-island.net, Ubuntu archive | MIT |
| GLU 9.0.2, built as `libGLU.a` (`libs/glu.sh`, fetched, not copied here) | Silicon Graphics, Ubuntu archive | SGI Free Software License B 2.0 and MIT |
| freeglut 3.8.0, built as `libglut.a` (`libs/freeglut.sh`, fetched, not copied here) with `libs/patches/freeglut`, (C) Pawel W. Olszta and contributors | github.com/freeglut/freeglut | MIT |
| Motif 2.3.8, `libXm` (`libs/motif.sh`, fetched, not copied here) | The Open Group, Ubuntu archive | LGPL-2.1-or-later |
| gl4es 1.1.6, built into `libGL.a` (`libs/gl4es.sh`, fetched, not copied here), (C) Sebastien Chevalier and Ryan Hileman | github.com/ptitSeb/gl4es | MIT |
| Qt 6.8.6 LTS: qtbase, qtdeclarative, qtsvg, qtimageformats, qtwayland (`libs/qt*.sh`) | github.com/qt, tags `v6.8.6-lts-lgpl` | LGPL-3.0-only (the parts built here); Qt's bundled HarfBuzz (MIT), PCRE2 (BSD), double-conversion (BSD), libjpeg (IJG), md4c (MIT), SQLite (public domain) |
| Qt Shader Tools 6.8.6 (`libs/qtshadertools.sh`): the program `qsb`, run while Qt is built, never linked into a program | github.com/qt/qtshadertools | GPL-3.0-only |
| `libs/patches/qtbase/posix-spawn.patch` | changes to qtbase's own files | those files' licences (LGPL-3.0-only; forkfd is MIT) |
| Hunspell 1.7.2 (`libs/hunspell.sh`) | github.com/hunspell/hunspell | LGPL-2.1-or-later or MPL-1.1 |
| ICU 76.1 (`libs/icu.sh`, fetched, not copied here) | github.com/unicode-org/icu | Unicode-3.0 |
| libdecor 0.2.2, built as `libdecor-0.a` (`libs/libdecor.sh`) | gitlab.freedesktop.org/libdecor, Ubuntu archive | MIT |
| utf8proc 2.9.0 (`libs/utf8proc.sh`) | Ubuntu archive | MIT, with the Unicode data licence |
| Qt Linguist tools 6.8.6 (`libs/qttools.sh`): run while a program is built, never linked into one | github.com/qt/qttools | GPL-3.0-only with the Qt exception |
| OpenSSL 3.5.2 (`libs/openssl.sh`) | github.com/openssl/openssl | Apache-2.0 |
| libtorrent-rasterbar 2.0.10, and Boost 1.83's headers (`libs/libtorrent.sh`) | Ubuntu's archive of the original sources | BSD-3-Clause; BSL-1.0 |
| qBittorrent 5.1.2 (`programs/qbittorrent.sh`): built to test Qt, not distributed | github.com/qbittorrent/qBittorrent | GPL-2.0-or-later |
| FeatherPad 1.6.4 (`tests/qt/programs.sh`): built to test Qt, not distributed | github.com/tsujan/FeatherPad | GPL-3.0-or-later |
| The widgets gallery of qtbase's examples (`tests/qt/gallery`): compiled from qtbase's sources, not copied here | github.com/qt/qtbase | BSD-3-Clause |
| The Qt Quick Controls gallery of qtdeclarative's examples (`tests/qt/programs.sh`): compiled from its sources, not copied here | github.com/qt/qtdeclarative | BSD-3-Clause |
| Pentobi 27.1 (`programs/pentobi.sh`): built to test Qt Quick, not distributed | github.com/enz/pentobi | GPL-3.0-or-later |
| `libs/gtk3.sh` | GTK 3.24.43, GNOME | LGPL-2.0-or-later |
| `libs/gtk4.sh` | GTK 4.16.12, GNOME | LGPL-2.0-or-later |
| `libs/gtksourceview.sh`, `gtksourceview5.sh` | GtkSourceView 4.8.4 and 5.14.2, GNOME | LGPL-2.1-or-later |
| `libs/mousepad.sh` | Mousepad 0.6.1, Xfce | GPL-2.0-or-later |
| `libs/openssl-fork.sh` | OpenSSL 3.5.2 | Apache-2.0 |
| `libs/librsvg.sh` | librsvg 2.58.5 and its gdk-pixbuf loader, GNOME | LGPL-2.1-or-later |
| `libs/glib-networking.sh` | glib-networking 2.80.0, GNOME | LGPL-2.1-or-later |
| xkbcomp, xeyes, xclock, xcalc, xlogo, rendercheck | X.Org, Ubuntu archive | MIT |
| DejaVu Sans and Sans Mono, in the downloaded runtime as `fonts/` | The system's `fonts-dejavu-core` and `fonts-dejavu-extra` (dejavu-fonts.github.io) | Bitstream Vera and DejaVu, `LICENSE.dejavu.txt` |
| GTK 3.24.43, GTK 4.16.12, GtkSourceView 4.8.4 and 5.14.2, libadwaita 1.5.0 (`libs/patches/libadwaita`), libgee 0.20.6, libsoup 3.4.4, MPFR 4.2.1, MPC 1.3.1, GMP 6.3.0, babl 0.1.108 | GNOME and GNU | LGPL |
| Little CMS 2.16, nghttp2 1.59.0, libpsl 0.21.2 with the public suffix list (MPL-2.0), SQLite 3.45.1 | each project | MIT; MIT; MIT; public domain |
| Test programs only: Mousepad 0.6.1, GNOME Calculator 46.3, Baobab 46.0 | Xfce, GNOME | GPL-2.0-or-later, GPL-3.0-or-later |


## Programs built by programs/ (not part of the package)

Chocolate Doom (GPL-2.0-or-later) with Freedoom's data (BSD-3-Clause); ScummVM (GPL-3.0-or-later) with Beneath a Steel Sky
(freeware, under the licence in its package); vkQuake (GPL-2.0-or-later) with LibreQuake's data (BSD-3-Clause, its QuakeC
GPL-2.0); vkcube of Vulkan-Tools (Apache-2.0) with volk (MIT).
| GTK 3.24.43, GTK 4.16.12, GtkSourceView 4.8.4 and 5.14.2, libadwaita 1.5.0 (`libs/patches/libadwaita`), libgee 0.20.6, libsoup 3.4.4, MPFR 4.2.1, MPC 1.3.1, GMP 6.3.0, babl 0.1.108 | GNOME and GNU | LGPL |
| Little CMS 2.16, nghttp2 1.59.0, libpsl 0.21.2 with the public suffix list (MPL-2.0), SQLite 3.45.1 | each project | MIT; MIT; MIT; public domain |
| Test programs only: Mousepad 0.6.1, GNOME Calculator 46.3, Baobab 46.0 | Xfce, GNOME | GPL-2.0-or-later, GPL-3.0-or-later |

## Libraries built by `libs/`
Each keeps its own licence, listed with its version in `libs/README.md`; the sources are the pinned releases the recipes name.
The patches in `libs/patches/` are under the licence of the library they change. The EGL and KHR headers copied beside libepoxy are
Khronos headers under Apache-2.0 and MIT.

A program linked statically with the LGPL libraries above is distributed with what lets its user link it again with another
build of them: its object files or its source, and this recipe.

The everyday programs: mpv 0.38.0 (GPL-2.0-or-later) over FFmpeg 7.1.1 (LGPL-2.1-or-later, built with no GPL part), libass
0.17.1 (ISC) and libplacebo 6.338.2 (LGPL-2.1-or-later), mpv with `libs/patches/mpv` applied; swayimg 3.8 (MIT) over json-c 0.17 (MIT); Schism Tracker 20250415
(GPL-2.0-or-later); utf8proc (MIT).

The PDF viewer (built by `programs/zathura.sh`, not part of the package): zathura 0.5.4 and zathura-pdf-poppler 0.3.3 (Zlib), girara 0.4.2
(Zlib), Poppler 25.03.0 (GPL-2.0-or-later), libmagic of file 5.45 (BSD-2-Clause).

GIMP and what it is built over (`programs/gimp.sh`):

| What | From | Licence |
|---|---|---|
| GIMP 3.0.4 (`programs/gimp.sh`); `libs/patches/gimp`: built to test, not distributed | gimp.org, Ubuntu's archive of the release | GPL-3.0-or-later |
| babl 0.1.114 and GEGL 0.4.62 (`libs/babl.sh`, `libs/gegl.sh`; `libs/patches/gegl`) | github.com/GNOME | LGPL-3.0-or-later; GEGL's `common-gpl3+` operations GPL-3.0-or-later |
| libmypaint 1.6.1; mypaint-brushes 1.3.1 (data) | github.com/mypaint | ISC; CC0-1.0 |
| Exiv2 0.28.5, gexiv2 0.14.3 | github.com/Exiv2/exiv2, github.com/GNOME/gexiv2 | GPL-2.0-or-later |
| appstream-glib 0.8.3 | github.com/hughsie/appstream-glib | LGPL-2.1-or-later |
| json-glib 1.10.6 | github.com/GNOME/json-glib | LGPL-2.1-or-later |
| json-c 0.17 | github.com/json-c/json-c | MIT |
| libarchive 3.7.7, bzip2 1.0.8, liblzma of XZ 5.6.3 | their repositories on github.com | BSD-2-Clause; bzip2's BSD-like licence; 0BSD |
| libcurl 8.11.1, without TLS; libuuid of util-linux 2.40.4 | github.com/curl/curl, github.com/util-linux/util-linux | curl licence; BSD-3-Clause |
| `dist/page/` of the published package: orivon-shim and what it bundles, among them just-bash, zlib, Brotli and Zstandard | github.com/OrivonBrowser/orivon-shim | MIT; the others' notices in the `*.LEGAL.txt` files beside |
