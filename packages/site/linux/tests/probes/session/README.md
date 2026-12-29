# Probes of the session

Small programs that ask the bus, the portal and the notification service what a program asks, one line a check.

| File | What it asks |
|---|---|
| `bus.c` | `org.freedesktop.DBus`: methods, properties, names, `NoReply` |
| `match.c` | Match rules of every key, unicast signals, monitoring |
| `wire.c` | Every type between two connections, descriptors, sizes and counts at their limits |
| `raw.c` | Authentication, broken messages, big-endian ones, by a socket written by hand |
| `names.c` | Names that are not there, on both buses: each has to answer at once |
| `portal.c`, `portal.json` | Settings and their change, addresses, inhibit, notifications, the portals that are not there |
| `uri.c`, `uri.json` | An address asked for without a click: the page's question, answered yes and no |
| `gdbus.c` | The bus as GLib uses it: names, an exported object, a `GApplication`, what is asked of the portals |
| `trash.c` | `g_file_trash` of a program's own file (needs `libs/glib.sh`'s GLib) |
| `two.c` | Two processes: a call across, one that ends in the middle of it, one killed while it owns a name |
| `many.c` | A program's 64 connections, which a forked child shares |
| `refuse.c` | What GLib tells a program of an address or file the portal will not open |
| `suites.sh`, `drive.c` | What others wrote (D-Bus's tools, GLib's `gdbus` tool and tests, `notify-send`), built from pinned sources; `drive.c` runs several over one bus as a script says |
| `click.c`, `gclick.c`, `inhibit.c`, `desk.c` | A notification clicked, and idle inhibited over a hidden tab: `desk.c` is built for this computer and runs on the browser's session bus, takes its notifications, clicks them, and logs what keeps the screen awake |
| `qt/` | A Qt program: QtDBus, `QDesktopServices::openUrl`, light and dark changing (built with CMake and `tool/cmake/qt.cmake`, `-DCMAKE_PROJECT_INCLUDE=.../qt-wayland.cmake`) |
| `gtksettings.c`, `portal.json` | What a GTK 3 or GTK 4 program is told of the appearance, and of a change (built and run by hand) |
| `gtkopen.c`, `gtkopen.json` | A GTK 3 program opens an address after a click, without a question (built and run by hand) |
| `introspect.c`, `compare.py` | What is served, held against xdg-desktop-portal's XML (`compare.py <output> <xml folder>`) |

`run.sh` builds and runs them; `LINUX=1 run.sh` runs the first four against `dbus-daemon`. The limits `wire.c` checks
and the refusal of a message before `Hello` are this bus's own, and the daemon answers them otherwise.

A GTK probe is linked with its set (`orivon-pkg-config --static --cflags --libs gtk+-3.0` or `gtk4`) and run with
`--files <folder holding glib-2.0/schemas/gschemas.compiled> --env XDG_DATA_DIRS=/orivon/app`.
