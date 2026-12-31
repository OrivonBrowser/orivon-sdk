# The libraries under the toolkits

One recipe a library. Each fetches a release pinned by SHA-256, builds it for this machine and with the C library, installs it
into a prefix with pkg-config files, and runs the library's own tests on both.

    <name>.sh [fetch] [linux] [wasm] [test-linux] [test-host]     KIND=fork (default) or eh
    all.sh <fork|eh> [steps]                                       every recipe, in order
    ../tools/deps.sh put|get <fork|eh>                             the built prefix, as an archive on a branch
    fc-cache.sh <fonts folder> <out folder>                        fontconfig's cache of the fonts a page ships

The machine needs, beyond a compiler, meson and ninja: `glib-compile-resources`, `glib-compile-schemas`, `gdbus-codegen`,
`glib-mkenums`, `wayland-scanner`, `valac` with the `.vala` bindings (`libgtk-4-dev`, `libadwaita-1-dev`, `libgee-0.8-dev`,
`libgtksourceview-5-dev`, `libsoup-3.0-dev`), `itstool` with `python3-libxml2`, `sassc`, `jq`, `zstd`, `tcl`,
`autoconf-archive`, `publicsuffix`, `libgirepository1.0-dev`, `desktop-file-utils` (Baobab), `intltool` (Xarchiver); for the data a GTK program ships, `xkbcli`
(`libxkbcommon-tools`), `rsvg-convert` (`librsvg2-bin`), `gtk4-encode-symbolic-svg`, `gtk-update-icon-cache` and the DejaVu
fonts (`fonts-dejavu-core`, `fonts-dejavu-extra`).

They need the C library's env (`BW_ROOT`, `SHIM`, `BW_TOOLS`, `W`) and its sysroots. Prefixes are `$W/deps/<kind>`, and
`$W/deps/linux` for the builds of this machine. Libraries are static. Paths built into them are those a program sees: `/usr`,
`/etc`, `/var`. The `.pc` files find their own prefix.

## The two kinds

`fork` is for C toolkits and programs. `eh` (C++ with exceptions) has no `fork()`, so GLib, D-Bus and what stands on them (Cairo's
GObject part, Pango, gdk-pixbuf, Graphene, ATK, librsvg) are built for `fork` alone, and HarfBuzz is built without GLib there.

## Versions, licences and tests

Counts are of the `fork` build; `eh` gave the same for libxkbcommon, fontconfig, FriBidi and libtiff, and 30 of 30 for HarfBuzz. "here" is the C library's host; "Linux" is the same source on this machine.

| Library | Version | Licence | Tests on Linux | Tests here |
|---|---|---|---|---|
| zlib | 1.3.1 | Zlib | C library's recipe | C library's recipe |
| libmagic (file) | 5.45 | BSD-2-Clause | not run | not run |
| JSON-GLib | 1.10.6 | LGPL-2.1-or-later | not run | not run |
| Poppler, GLib frontend | 25.03.0 | GPL-2.0-or-later | not run | not run |
| girara | 0.4.2 | Zlib | not run | not run |
| Expat | 2.6.4 | MIT | not run | not run |
| libpng | 1.6.44 | libpng-2.0 | C library's recipe | C library's recipe |
| libjpeg-turbo | 3.1.1 | IJG, BSD-3-Clause, Zlib | C library's recipe | C library's recipe |
| PCRE2 | 10.45 | BSD-3-Clause | not run | not run |
| GLib | 2.82.5 | LGPL-2.1-or-later | C library's recipe | C library's recipe |
| libdbus | 1.14.10 | AFL-2.1 or GPL-2.0-or-later | C library's recipe | C library's recipe |
| libxml2 | 2.13.5 | MIT | C library's recipe | C library's recipe |
| ICU | 76.1 | Unicode-3.0 | not run | not run |
| SQLite | 3.45.1 | public domain | not run | not run |
| utf8proc | 2.9.0 | MIT | not run | not run |
| Hunspell | 1.7.2 | LGPL-2.1-or-later or MPL-1.1 | not run | not run |
| libdecor | 0.2.2 | MIT | not run | not run |
| libwayland | 1.23.1 | MIT | 25 of 25 | 21 of 24: two compare a function's address with 0x1 to 0x3, which a function's address here can be; one expects a read of address 0 to fault |
| wayland-protocols | 1.45 | MIT | 173 of 173 | data |
| xkeyboard-config | 2.41 | MIT and others (its COPYING) | data | data |
| libxkbcommon | 1.7.0 | MIT | 21 of 21 | 20 of 21: one gives each command 0.7 s, less than a program takes to start here |
| FreeType | 2.13.3 | FTL or GPL-2.0 | C library's recipe | C library's recipe |
| pixman | 0.42.2 | MIT | C library's recipe | C library's recipe |
| fontconfig | 2.15.0 | MIT-style (HPND) | 13 of 13 | 12 of 13; the thirteenth (3000 threads) passes with a memory limit of 6 GB |
| FriBidi | 1.0.16 | LGPL-2.1-or-later | 8 of 8 | 8 of 8 |
| HarfBuzz | 10.2.0 | MIT (Old MIT) | 448 pass, 16 skipped | 447 pass, 14 skipped |
| Cairo | 1.18.0 | LGPL-2.1 or MPL-1.1 | C library's recipe | C library's recipe |
| librsvg | 2.58.5 | LGPL-2.1-or-later | a program drawing a gradient, shapes and a path | the same program prints the same pixels |
| Pango | 1.56.3 | LGPL-2.0-or-later | 20 pass, 6 skipped, 1 error | 23 pass, 3 skipped, the same 1 error |
| libtiff | 4.7.0 | libtiff | 157 of 157 | 157 of 157 |
| libwebp | 1.5.0 | BSD-3-Clause | has none | has none |
| gdk-pixbuf | 2.42.12 | LGPL-2.1-or-later | 23 of 23 | upstream builds none here; a program saving and loading PNG, JPEG, TIFF, BMP and ICO prints what Linux prints |
| Graphene | 1.10.8 | MIT | 21 of 21 | 20 of 21: a rectangle interpolation compares unequal |
| libepoxy | 1.5.10 | MIT | 4 of 4 (those that need no display) | a program with a stand-in `eglGetProcAddress` |
| GLU | 9.0.2 | SGI-B-2.0 and MIT | not run | not run |
| gl4es | 1.1.6 | MIT | not run | not run |
| Motif (libXm) | 2.3.8 | LGPL-2.1-or-later | not run | not run |
| at-spi2-core | 2.52.0 | LGPL-2.1-or-later | 5 of 9 | 5 of 9, the same four fail: they need a session bus |
| shared-mime-info | 2.4 | GPL-2.0-or-later (data) | data | data |
| hicolor-icon-theme | 0.18 | GPL-2.0-or-later (data) | data | data |
| adwaita-icon-theme | 47.0 | LGPL-3.0 or CC-BY-SA-3.0 | data | data |
| gsettings-desktop-schemas | 46.0 | LGPL-2.1-or-later | data | data |

### Libraries of GNOME programs

| Library | Version | Licence | Tests here |
|---|---|---|---|
| libadwaita | 1.5.0 | LGPL-2.1-or-later | not run |
| GtkSourceView | 5.14.2 | LGPL-2.1-or-later | not run |
| OpenSSL (`openssl-fork.sh`) | 3.5.2 | Apache-2.0 | not run |
| glib-networking (OpenSSL backend) | 2.80.0 | LGPL-2.1-or-later | libsoup over https: 2 of 2 |

## What a program that uses them needs

- `libffi.pc` is the C library's: add its sysroot's `lib/wasm32-wasi/pkgconfig` to `PKG_CONFIG_LIBDIR`.
- A build that runs tools (`glib-compile-resources`, `gdbus-codegen`) takes this machine's: of the built programs the prefix keeps
  only `fc-cache` and D-Bus's.
- Link with `pkg-config --static`, and with wasm-opt's pass in a `fork` build (`WASIXCC_RUN_WASM_OPT=yes`): without it the
  program ends with status 45 and says nothing.
- A GResource registers itself from a constructor in a file of its library that nothing names: the `.pc` file asks for it
  with `-Wl,-u,<name>_get_resource`, which the C library's linker takes as Linux's does (the member is linked).
- A static program loads no GIO module: `pkg-config --libs gioopenssl` (libsoup's `.pc` requires it) links GLib's TLS in.
- GLib calls callbacks through pointers of other types: `ORIVON_CALL_CASTS=1` allows it, and the host says so once otherwise.
- libepoxy has no `dlopen`: every function comes from the EGL library's `eglGetProcAddress`, which has to answer core EGL and
  GLES functions too (`EGL_KHR_get_all_proc_addresses`). Link `-lEGL -lGLESv2` after `-lepoxy`.
- gdk-pixbuf has its loaders built in. SVG's is librsvg's, linked into a program that asks for it (`pixbufloader-svg.pc`):
  the `.pc` files of GTK 3 and GTK 4 do, so every GTK program reads SVG, and a program of gdk-pixbuf alone does not. It adds
  about 17 MB to a program, 4 MB gzipped. The two GTK sets each carry it with the licences of the crates in it
  (`share/licenses/librsvg/crates.txt`).
- A GTK program's OpenGL is OpenGL ES. A `GtkGLArea` whose `allowed-apis` is desktop OpenGL alone (gtk4-demo's
  Shadertoy) says "Unable to create a GL context", as on a Linux that offers GTK no desktop OpenGL (`GDK_DISABLE=gl-api`).
- A program that names `shm_open`, `sem_open` or `shmat` and starts threads is published with the memory its family shares
  (`wasix-runnable.mjs`), which more than doubles its code. A GTK program names none: OpenSSL's wait for random, which would,
  is patched out (`patches/openssl-fork`).
- fontconfig's first match takes about 450 ms with 22 fonts and no cache (configuration 150 ms, scanning 130 ms), so a page ships
  a cache made by `fc-cache.sh`. The cache counts a folder as changed when its modification time differs.
