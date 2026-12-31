# The X window manager

Rootless Xwayland draws each X window into a surface of its own and leaves placing them to a window manager. This one runs
in the display Worker and is an X client over the connection Xwayland is given with `-wm`.

| File | What it is |
|---|---|
| `port.ts` | The service `$ORIVON_XWM`: one manager for each connection |
| `manager.ts`, `ewmh.ts`, `window.ts`, `props.ts`, `atoms.ts` | Map, place, focus, close; dialogs, menus, titles, `_NET_WM_*` |
| `dnd.ts` | What is dropped from outside the page on an X window, as its XDND source (`tests/xwm/dnd.sh`) |
| `selection.ts` | The clipboard, joined with the display's (`ClipboardLink`), large ones by INCR |
| `surfaces.ts` | Joins what the manager knows of a window with the surface the Wayland server saw |
| `shell.ts` | What it asks of the display (`XwmShell`) and what the display tells it (`XwmControls`) |
| `serve.ts`, `clipboard.ts` | The managers of one display Worker, and the clipboard the Wayland programs, the X programs and the page share |
| `x11/` | The X protocol it needs |

A program that puts a window away (`XIconifyWindow`) gets the row of titles the Wayland programs have: the window is
unmapped and marked `_NET_WM_STATE_HIDDEN`, its row follows its title, and the person's click, `XMapWindow`, `XRaiseWindow` or `_NET_ACTIVE_WINDOW`
brings it back. A title bar a program draws itself is dragged by `_NET_WM_MOVERESIZE` while the button is down.

The first normal window that can be as large as the canvas fills it; others float under a title bar, a dialog over the middle of its parent; menus and
tooltips are popups where the program puts them.

## Starting Xwayland

`libs/xwayland/xsession.c`, run as `xsession <program> [argument]...`, listens on the X socket, starts the program, and
starts Xwayland when somebody first connects, handing it a connection to `$ORIVON_XWM`. It ends as its program does. Programs
and Xwayland are one family, so a page runs its X programs through it. `ORIVON_XWAYLAND_ARGS` adds arguments (a font path).

## Keymaps

Xwayland looks a keymap up by the hash of its source in `/usr/share/X11/xkb/compiled` (`ORIVON_XKM_DIR`) and runs
`xkbcomp` (`ORIVON_XKBCOMP`) only when it is not there. `tests/xwm/keymaps.sh` makes the files by a run in a tab, for the
server's own default and the page's US layout; `libs/x11-runtime.sh` takes them into the package. Another layout is
compiled at run time.

## What the package holds

`libs/x11-runtime.sh` gathers the server, `xsession`, `xkbcomp` and their data, and `libs/prepare-wasm.mjs` takes the
debug sections out of the programs and lets the host give a program shared memory at its first mapping instead of from the
start (MIT-SHM needs it; a program that never attaches a segment is not rewritten for it). The site serves this only
for a program that speaks X11 and no Wayland, and for one that can start programs and has such a program among its files.

## Fonts

A site serves the core fonts Ubuntu's `xfonts-base` and `xfonts-75dpi` give an X server, with their aliases (`fixed`, which
a program like xterm asks for when told nothing, is one of `misc`), and names both folders with `-fp`
(`libs/xfonts.sh`, `serve/x11.js`). A font is fetched when a program opens it. The two fonts built into the server,
`fixed` and `cursor`, are what is left where the folders are not served.

## What is not there

A window that asks to start put away (`IconicState` in `WM_HINTS`) starts shown: there is no surface to put away before
it is mapped. Window icons, struts, several desktops, `_NET_MOVERESIZE_WINDOW`, `_NET_WM_PING` and keyboard moves and
resizes. `_NET_SUPPORTED` names what works.

## Tests

| Script | What it judges |
|---|---|
| `tests/xwm/run.sh` | The manager against this computer's Xwayland under Weston |
| `tests/xwm/tab.sh` | X programs in a tab, their pictures against the same programs on Xvfb; `SCRIPT=tests/xwm/steps/xterm.json` types, copies, pastes, opens a menu and resizes |
| `tests/xwm/clipboard.sh` | Copy and paste between a Wayland program, xterm and the page |
| `tests/xwm/x11perf.sh` | Every x11perf test completes in the tab where it does on Xvfb; no pixels are compared |
| `tests/xwm/checked.sh` | The patched X server, built for this computer with AddressSanitizer, over many starts and ends |
| `tests/xwm/first.mjs` | The time from `spawn` to the first window |
