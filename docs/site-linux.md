# Linux programs with windows

For a developer whose program is written for Linux and has a window, who wants it in a web page with no change to its source.

It is compiled with Orivon's C library and drawn by a display server inside the page; `orivon-sdk` does all of it, with nothing else to install.

## What to type

In the folder of a `meson.build`, `CMakeLists.txt`, `*.pro`, `configure` (or `configure.ac`) or `Makefile` that compiles C or C++:

```bash
npx orivon-sdk init
npm start
```

`init` says what it found, such as `Linux program found (Meson, GTK 4)`, writes `orivon.json` with a `linux` block, writes `package.json` where there is none, adds the `start` and `build` scripts it lacks and installs. `npx orivon-sdk start` works with no `init` before it, too. A folder that holds one `.wasm` built with Orivon's C library gets `"linux": { "program": "app.wasm" }`. A folder with a page of its own (an `index.html`) is a site and stays one, whatever C sources, Makefile or `.wasm` lie beside it: it is a Linux program with a written `linux` block, or after `init --program <name>` or `init --libs <sets>`. A new program starts from a template:

```bash
npx orivon-sdk init my-app --template linux-gtk4      # or linux-wayland, linux-opengl, linux-sdl3, linux-qt6
cd my-app && npm start
```

You need Linux on x86-64, Node.js 22.18 or later, `make`, `pkg-config` and your project's own build tool (Meson and Ninja, CMake, or autotools). The first `npm start` fetches the compiler, the C library and the libraries your build files name into `~/.cache/orivon-sdk/linux` (`ORIVON_LINUX_CACHE` names another folder), each checked against the SHA-256 in the installed package, and says each as it goes. A save of a source file builds again, one build at a time; a failed build leaves the last site up and shows the compiler's own words. `npm run build` makes the site in `dist/`, and `check` reads it without building or fetching anything.

On Windows, build in WSL; a program already built, with `"build": false`, serves from Windows. macOS has a compiler kit of its own, and `linux native` needs a Linux computer.

## The `linux` block

```json
{ "linux": { "program": "program/app.wasm", "args": [], "files": "program/share", "env": {}, "alone": [],
    "build": { "libs": ["gtk4"], "kind": "fork", "program": "app", "configure": ["-Dx=y"] } } }
```

| Key | What it is |
|---|---|
| `program` | The WebAssembly program; left out where the build makes it |
| `args`, `env` | What the program is started with |
| `files` | A folder of data the program reads, shipped with the site |
| `alone` | Patterns of files kept out of the packs, such as `["music/**"]` |
| `microphone` | `true` where the program records and the build does not see it, as in an SDL program ([sound](../packages/site/linux/docs/sound.md)) |
| `build` | `false`: nothing is built. `true` or left out: built where the folder has a build system and no `program` is written. An object says how: `libs` (sets), `kind` (`fork` or `eh`), `program`, `configure` (passed to your configure step) |

A dependency that no set holds is named and the build stops. `kind` is `fork` for C programs and C toolkits and `eh` for C++ with exceptions (Qt); every object of a program is one kind.

The site asks Orivon for a cross-origin isolated page, and for `fs` only where the program is given files. Both are printed when the manifest is written.

## A page of your own

With no `index.html` the site shows the program in a page that fills the tab. A project with its own page keeps it and opens the display itself:

```js
import { openDisplay } from 'orivon-sdk/linux'

const display = await openDisplay({ parent: document.getElementById('window') })
display.start()   // the program of the `linux` block
```

## Building by hand

```bash
export ORIVON_BUILD=fork                       # or eh, the default
eval "$(npx orivon-sdk linux env)"             # compiler and libraries for CMake, Meson and configure
orivon-cc main.c $(npx orivon-sdk linux pkg-config --cflags --libs wayland-client) -o program/app.wasm
```

| `orivon-sdk linux ...` | What it does |
|---|---|
| `setup [<set>...]` | Fetches the compiler, the fonts and data, and the sets named |
| `libs add <set>... [--from <folder\|url>]`, `libs list` | Adds sets of libraries, or lists them |
| `env`, `pkg-config <args>` | The variables a build needs; `pkg-config` over the added libraries |
| `data <set>... <folder>` | Copies what a set reads while running into your `files` folder |
| `record <address> [seconds]` | Opens a built site in Chromium (your project needs `playwright`) and writes `orivon-files-ahead.txt`: what a start opens, fetched ahead next time |
| `native` | Runs `make linux`, the same source for this computer |

## What is supported

The libraries and what differs from Linux are in [Linux programs: libraries and differences](site-linux-libraries.md).
