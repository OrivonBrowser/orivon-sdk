# Linux programs: libraries and differences

For a developer of a [Linux program](site-linux.md) who wants to know what it can be built against, what behaves unlike Linux and what the LGPL asks.

## What to build against

Libraries are linked statically. A set is added by your build files or by `linux.build.libs`; the sizes are of the downloads.

| Library | How one links it | Set (download) | What differs from Linux |
|---|---|---|---|
| Wayland: `wayland-client`, `wayland-cursor`, `wayland-protocols`, `xkbcommon` | `pkg-config`, or `-lwayland-client` | `base` (9 MB) | The tab is the screen: no window leaves it |
| `wayland-egl`, OpenGL ES and EGL | `pkg-config wayland-egl egl glesv2` | `gl` (0.1 MB) | ES 3.0 over WebGL2; `eglSwapBuffers` costs a round trip, and a wrong draw call is reported after the next swap |
| Desktop OpenGL, GLU, GLUT | `-lGL -lGLU -lglut` | `libgl` (0.9 MB) | 2.1 only (by gl4es), no GLX; no GLUT menus |
| Vulkan | `pkg-config vulkan` | `vulkan` (0.8 MB) | Needs a browser with WebGPU; 1.1; dynamic rendering links and does nothing |
| X11: libX11, libxcb, Xt, Athena, Motif | `-lX11`, `-lXt`, `-lXaw`, `-lXm` | `x11` (15 MB) | Each program has an Xwayland of its own; no GLX, no DRI |
| GTK 3, GTK 4 | `pkg-config gtk+-3.0` or `gtk4` | `gtk3`, `gtk4` (7 and 6 MB) | No modules loaded while running; no dconf |
| Qt 6 (Core, Gui, Widgets, Quick, SQL, SVG, Network) | CMake or qmake | `qt6` | Plugins are linked in; `QFileDialog` is Qt's own; build kind `eh` |
| SDL 2, SDL 3 | `pkg-config sdl2` or `sdl3` | `sdl2`, `sdl3` (2.5 MB) | Built without D-Bus, so no native file dialogs |
| PulseAudio, ALSA | `pkg-config libpulse` or `alsa` | `sdl3` (or `sdl2`) | The browser plays sound only after a click or a key |
| D-Bus | `pkg-config dbus-1` | `base` | A session bus of the page's own: links, notifications, the file chooser portal, light or dark; no system daemons |

A dependency in no set and not built by you (`libadwaita`, GtkSourceView, GStreamer, libcurl) stops the build by name. Build other libraries into the same folder with the kit's own commands.

## What works, what differs, what does not run

| Area | Works | Differs from Linux | Does not run |
|---|---|---|---|
| Windows | Windows, popups, menus, title bar with minimize, maximize and close, move, resize, fractional scale | No task bar: minimized windows are a row at the bottom. A window that opens while another has the keyboard waits, marked `[new]` | |
| Keys and pointer | The person's layout, dead keys, input methods, wheel, touch, pointer lock, gamepads | The browser keeps Ctrl/Cmd+W, T and N, Ctrl+Tab, F12 and system keys | Programs that open `/dev` or udev for other devices |
| Clipboard and files | Copy and paste, drag and drop, the file chooser over D-Bus | A file the person picks or drops is under `/orivon/picked`; the program sees no other folder | Dragging out of the page |
| Programs and processes | Threads, `fork`, `exec` of the small shell and tools, several programs on one display | At most 4 GB of memory (3 GB where it can fork); a hidden tab gets no frames | systemd, CUPS and other daemons; DRM; a closed Linux binary |

## Files and limits

The files the build installs under `share/`, or the folder `linux.files` names, travel with the site; small ones in packs of up to 8 MiB. A site holds 4096 files, a manifest of 278,400 bytes and 64 MiB a file, and any size in all; the build says what yours uses and stops past a limit. An Orivon up to 0.2.0 runs a site past 512 MiB from the network each time and keeps nothing of it.

## If you ship a closed program with GTK or Qt

This is not legal advice; the licence texts decide. GTK, GLib, Pango and gdk-pixbuf are under the LGPL (2.1 or later); Qt is used here under the LGPL 3.0 (or buy a commercial licence). They are linked **statically** into your `.wasm`, and a site that serves the file distributes it. The LGPL lets you keep your own code closed if the person who gets the program can change the library and use the changed one. So, for each version you publish:

1. **Say it**: a notice on the site naming the libraries and licences, with their texts (in the `licenses/` folder of the cached libraries), and the LGPL 3.0 and GPL 3.0 for Qt.
2. **Offer the libraries' source**, as built: the sources named in each archive's `COMPONENTS.md` and any patch applied, from your server or a written offer. The releases carry `orivon-linux-sources-<set>.tar`.
3. **Offer what is needed to relink**: your object files or a static library, the exact link command, and the versions of the kit and of `orivon-sdk`.
4. **Allow it**: your terms must not forbid changing the program for one's own use, or reverse engineering it to debug such a change.

A program under the GPL or a compatible licence has none of this to add beyond its own licence's duties. SDL (zlib), Wayland (MIT) and the display (MIT) ask only for their notices.
