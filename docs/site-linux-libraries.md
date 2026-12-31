# Linux programs: libraries

For a developer of a [Linux program](site-linux.md) who wants to know what it can be built against and what the LGPL asks.

What behaves unlike Linux and the limits are in [Linux programs: differences and limits](site-linux-differences.md).

## What to build against

Libraries are linked statically. A set is added by your build files or by `linux.build.libs`; the sizes are of the downloads.

| Library | How one links it | Set (download) | What differs from Linux |
|---|---|---|---|
| Wayland: `wayland-client`, `wayland-cursor`, `wayland-protocols`, `xkbcommon` | `pkg-config`, or `-lwayland-client` | `base` (11 MB) | The tab is the screen: no window leaves it |
| `wayland-egl`, OpenGL ES and EGL | `pkg-config wayland-egl egl glesv2` | `gl` (0.2 MB) | ES 3.0 over WebGL2, no ES 1 (no `GLES/gl.h`); `eglSwapBuffers` costs a round trip, and a wrong draw call is reported after the next swap |
| SQLite, hunspell, utf8proc | `pkg-config sqlite3`, `hunspell`, `libutf8proc` | `base` | SQLite loads no extension |
| libdecor | `pkg-config libdecor-0` | `base` | No plugin is loaded, so it draws no frame of its own (and says so once on stderr); the frame is the display's |
| JPEG, TurboJPEG | `pkg-config libjpeg` or `libturbojpeg` | `base` | Without the processor's vector instructions |
| ICU | `pkg-config icu-uc icu-i18n` | `icu` | Its data is linked into the program, about 30 MB more |
| Desktop OpenGL, GLU, GLUT | `-lGL -lGLU -lglut` | `libgl` (0.9 MB) | 2.1 only (by gl4es), no GLX; no GLUT menus. `-lGL` comes before `-lEGL` and `-lGLESv2` on a link line, which define the same symbols. A swap interval of 0 is still bounded by the browser's frames |
| Vulkan | `pkg-config vulkan` | `vulkan` (0.8 MB) | Needs a browser with WebGPU; 1.1; dynamic rendering links and does nothing |
| X11: libX11, libxcb, Xt, Athena, Motif | `-lX11`, `-lXt`, `-lXaw`, `-lXm` | `x11` (16 MB) | Each program has an Xwayland of its own; no GLX, no DRI. Built for `fork` alone, so a Qt program (`eh`) cannot use it. A program links `-lXaw` or `-lXm`, not both: each brings a vendor shell of its own. The `.uid` files libMrm loads must come from a 32-bit `uil`: one of a 64-bit computer writes another layout. The core fonts are those of `xfonts-base` and `xfonts-75dpi`, each fetched when first opened; none at 100 dpi or scalable |
| GTK 3, GTK 4 | `pkg-config gtk+-3.0` or `gtk4` | `gtk3`, `gtk4` (11 and 10 MB) | No modules loaded while running (GTK 4's `reftest:` modules among them); no dconf; GIRepository reads a typelib but cannot call a function it names. Wayland only: `GDK_BACKEND=x11` finds no display. GTK draws with OpenGL ES alone (`GDK_GL=gles` is set). A GTK program reads SVG pictures (librsvg is linked into every GTK program, about 17 MB more, 4 MB compressed; there is no way to leave it out); the theme's icons are PNG; a program of gdk-pixbuf alone does not. A damaged picture is told as an unknown type. A symbolic icon of the theme is a 16 px PNG, so one drawn much larger is blurred. A site holds one program: a second one a program starts (gtk4-demo's application) is there only where your files hold it. A file's type is shown as `text/plain type`, not by its name, and the font chooser names no languages (no `iso-codes`). A static library exports what a shared one hides: a program function with the name of a private one of GTK is a duplicate symbol; fonts are DejaVu; the only printer of GTK 3 is "Print to File", and a print dialog (`gtk_print_operation_run`, GTK 4's `GtkPrintDialog`) is not there yet: the session's portal refuses `PreparePrint` and `Print` (`org.freedesktop.portal.Error.NotAllowed`), so a GTK program shows that printing is not possible in a tab |
| Qt 6 (Core, Gui, Widgets, Quick, SQL, SVG, Network) | CMake or qmake | `qt6` (62 MB) | Plugins are linked in; no SCTP sockets and no `QVulkanWindow`; `QFileDialog`'s `getOpenFileName` and its like open the computer's picker; build kind `eh` |
| SDL 2, SDL 3 | `pkg-config sdl2` or `sdl3` | `sdl2`, `sdl3` (2.9 and 2.6 MB) | Built without D-Bus, so no native file dialogs. Wayland only: `SDL_VIDEODRIVER=x11` says `x11 not available`. OpenGL ES, and desktop OpenGL (a context of it, the `opengl` renderer) only where the program also links libGL, the `libgl` set. A program that loads SDL with `dlopen` must link it instead (Schism Tracker: `--enable-sdl2-linking`). No OpenGL ES 1. The haptic API finds no device: rumble a gamepad with `SDL_GameControllerRumble` (SDL 3: `SDL_RumbleGamepad`). No MIDI without a `timidity.cfg` of your own in the site, and no Opus. For `SDL_GPU` or Vulkan, add the `vulkan` set and link with what `pkg-config --libs vulkan` says. `SDL_ttf` of SDL 2 is built without HarfBuzz: `TTF_SetFontDirection` and `TTF_SetFontScriptName` fail and complex scripts are not shaped. `SDL_GetBasePath` is the folder the program starts in, which holds its shipped files. A message box is printed on stderr; `SDL_OpenURL` fails and says so |
| PulseAudio, ALSA | `pkg-config libpulse` or `alsa` | `sdl3` (or `sdl2`) | The browser plays sound only after a click or a key |
| D-Bus | `pkg-config dbus-1` | `base` | A session bus of the page's own: links, notifications, the file chooser portal, light or dark; no system daemons |

A dependency in no set and not built by you stops the build by name. No set holds libadwaita, GtkSourceView, libsoup, poppler, libcurl or GStreamer; OpenSSL comes with `qt6` alone. libtiff reads no LZMA, Zstandard, WebP or JBIG data, and libsndfile (which `paplay` and PulseAudio programs read sound files with) no FLAC, Vorbis, Opus or MP3. `iconv` (and `g_convert`) to `UTF-16` or `UTF-32` writes no byte order mark, and text is sorted by code point, not by locale. `setlocale` accepts any locale name, one that does not exist included, and numbers keep the point of the `C` locale (the C library is musl, which does the same). Letters drawn in black and white follow FreeType 2.13.3, so some differ by a few pixels from those of Ubuntu 24.04, which has 2.13.2. PCRE2 has no JIT (`pcre2_jit_compile` answers `PCRE2_ERROR_JIT_BADOPTION`).

To add one, build its source into the folder the sets are in, `$ORIVON_PREFIX`, with the kit's commands, static only. After `eval "$(npx orivon-sdk linux env)"`, and in the library's folder:

```bash
cmake -S . -B out -DCMAKE_INSTALL_PREFIX="$ORIVON_PREFIX" -DBUILD_SHARED_LIBS=OFF -DCMAKE_SKIP_RPATH=ON && cmake --build out && cmake --install out    # a CMake project
orivon-configure --prefix="$ORIVON_PREFIX" --disable-shared && make && make install                      # a configure script
```

`BUILD_SHARED_LIBS=OFF` is needed where a project builds a shared library unless told not to, and `CMAKE_SKIP_RPATH=ON` where it installs a program too: without it `cmake --install` looks for a second link of that program which was never made. A project that asks for TLS needs it switched off (curl: `-DCURL_ENABLE_SSL=OFF -DCURL_USE_LIBPSL=OFF`), since OpenSSL comes with `qt6` alone. `pkg-config` and CMake find it from then on. Meson needs the kit's cross file (`share/orivon.meson` in `$ORIVON_KIT`). A project that keeps its own `orivon-libs/` folder keeps what you built with it; a set there that is from another version of `orivon-sdk` is taken again at the next `libs add` or build.

## The network

A program that listens for connections or binds a UDP port asks for it in `capabilities` of `orivon.json`, as any site does ([manifest](manifest.md)), and the person is asked once:

```json
{ "capabilities": { "net": { "tcp": { "listen": { "network": ["45871"] } }, "udp": { "bind": { "network": ["45871"] } } } } }
```

Without it `bind` of a UDP port and `listen` on every address fail with `EACCES`; a server on `127.0.0.1` still answers the program's own processes. Connecting out is a permission too.

## If you ship a closed program with GTK or Qt

This is not legal advice; the licence texts decide. GTK, GLib, Pango, gdk-pixbuf and librsvg (in every GTK set) are under the LGPL (2.1 or later); librsvg's Rust crates include `cssparser`, `selectors` and `dtoa-short` under the MPL-2.0; Qt is used here under the LGPL 3.0 (or buy a commercial licence). They are linked **statically** into your `.wasm`, and a site that serves the file distributes it. The LGPL lets you keep your own code closed if the person who gets the program can change the library and use the changed one. So, for each version you publish:

1. **Say it**: a notice on the site naming the libraries and licences, with their texts (in the `licenses/` folder of the cached libraries, and `share/licenses/librsvg/` for librsvg's crates), and the LGPL 3.0 and GPL 3.0 for Qt.
2. **Offer the libraries' source**, as built: the sources named in each archive's `COMPONENTS.md` and any patch applied, from your server or a written offer. The releases carry `orivon-linux-sources-<set>.tar`.
3. **Offer what is needed to relink**: your object files or a static library, the exact link command, and the versions of the kit and of `orivon-sdk`.
4. **Allow it**: your terms must not forbid changing the program for one's own use, or reverse engineering it to debug such a change.

A program under the GPL or a compatible licence has none of this to add beyond its own licence's duties. SDL (zlib), Wayland (MIT) and the display (MIT) ask only for their notices.
