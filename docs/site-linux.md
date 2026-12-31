# Linux programs with windows

For a developer whose program is written for Linux and has a window, who wants it in a web page with no change to its source.

It is compiled with Orivon's C library and drawn by a display server inside the page; `orivon-sdk` does all of it, with nothing else to install.

## What to type

In the folder of a `meson.build`, `CMakeLists.txt`, `*.pro`, `configure` (or `configure.ac`) or `Makefile` that compiles C or C++:

```bash
npx orivon-sdk init
npm start
```

`init` says what it found, such as `Linux program found (Meson, GTK 4)`, writes `orivon.json` with a `linux` block, writes `package.json` where there is none, adds the `start` and `build` scripts it lacks and installs. `npx orivon-sdk start` works with no `init` before it, too. A folder that holds one `.wasm` built with Orivon's C library gets `"linux": { "program": "app.wasm" }`. A folder with a page of its own (an `index.html` at its root, or in `site`, `public` or `www`) is a site and stays one, whatever C sources, Makefile or `.wasm` lie beside it (HTML documentation in `docs/` beside a build file is no such page): it is a Linux program with a written `linux` block, or after `init --program <name>` or `init --libs <sets>`. A new program starts from a template:

```bash
npx orivon-sdk init my-app --template linux-gtk4      # or linux-wayland, linux-opengl, linux-sdl3, linux-qt6
cd my-app && npm start
```

You need Linux on x86-64, Node.js 22.18 or later, `make`, `pkg-config` and your project's own build tool (Meson and Ninja, CMake, or autotools). The first `npm start` fetches the compiler, the C library and the libraries your build files name into `~/.cache/orivon-sdk/linux` (`ORIVON_LINUX_CACHE` names another folder), each checked against the SHA-256 in the installed package, and says each as it goes. A save of a source file builds again, one build at a time; a failed build leaves the last site up and shows the compiler's own words. `npm run build` makes the site in `dist/`, and `check` reads it without building or fetching anything.

On Windows, build in WSL; a program already built, with `"build": false`, serves from Windows. macOS has a compiler kit of its own, and `linux native` needs a Linux computer.

## Where the build differs from your computer's

- The compiler is clang: a source that gcc only warns about can stop, as `register` in C++17 or a function a strict `-std=c99` hides. Pass the flags through `linux.build.configure`, such as `"CXXFLAGS=-std=gnu++14"` or `"-DCMAKE_C_FLAGS=-D_GNU_SOURCE"`.
- Every library is static: a Makefile that links with `-l` alone names what each library needs in turn, as `-lcairo -lpixman-1 -lfreetype`, or asks `orivon-pkg-config --static --libs`.
- A configure script that is not autoconf's gets the compiler in `CC`, `CXX` and their like but no `--host`, and may take your computer's compiler where it cannot run what it built: give it its own option for a cross build through `linux.build.configure`.
- `wasm-ld: function signature mismatch` in a link means that call stops the program: declare the function as it is defined. A `wasm-opt` `parse exception` after it has the same cause.
- A build that runs a program it has just compiled, a code generator for one, stops with `Exec format error`: that program is built for the web. Meson runs it with `wasix-run` (Node.js 24), which comes with `orivon-sdk` in the project's `node_modules/.bin`. For `make` and CMake, tell your computer's kernel once, in the project's folder and until it starts again, to hand such programs to `wasix-run`:

  ```bash
  printf '#!/bin/sh\nexec "%s" --unmarked --dir / --cwd "$PWD" "$@"\n' "$PWD/node_modules/.bin/wasix-run" | sudo tee /usr/local/bin/orivon-run
  sudo chmod +x /usr/local/bin/orivon-run
  printf '%s\n' ':orivon:M::\x00asm::/usr/local/bin/orivon-run:' | sudo tee /proc/sys/fs/binfmt_misc/register
  ```

- A variable that a header of old C defines is a `duplicate symbol`: `-fcommon` does nothing here. The linker takes the first with a word in `linux.build.configure`, another for each build system: `"LDFLAGS=-Wl,--allow-multiple-definition"` for a configure script, `"-DCMAKE_EXE_LINKER_FLAGS=-Wl,--allow-multiple-definition"` for CMake, `"-Dc_link_args=-Wl,--allow-multiple-definition"` for Meson (`-Dcpp_link_args` in C++), `"QMAKE_LFLAGS+=-Wl,--allow-multiple-definition"` for qmake, and `"CC=orivon-cc -Wl,--allow-multiple-definition"` for a Makefile (`CXX=orivon-c++ ...` where that links), whose own `LDFLAGS` one given here would replace.
- A precompiled header is put in front of every source as text, so a source that does not include it is built as on Linux, only slower. To build without it, `"-DCMAKE_DISABLE_PRECOMPILE_HEADERS=ON"` or `"-Db_pch=false"` in `linux.build.configure`; for qmake, take `precompile_header` out of the `.pro`.
- The kit's compiler is clang, which trusts C's aliasing rules more than gcc does: old C that reads one struct through a pointer to another is built with no error and goes wrong as it runs (Grace drew no letters, with clang on Linux too). `"CFLAGS=-O2 -fno-strict-aliasing"` in `linux.build.configure`.
- `configure` runs in `build/orivon`, apart from the sources. Where that build fails (a script that looks for a file beside itself without `$srcdir`), it is built in a copy of them, `build/orivon-src`, which takes your later changes. A folder already configured for your computer still stops: run `make distclean` first.
- Qt's own tools, `lrelease` among them, come with the `qt6` set and are on the build's `PATH`.
- The libraries keep their protocol tables to themselves, so a program may carry a generated copy of its own of a protocol a toolkit speaks too (`xdg-shell` is the common one), as on Linux.
- A program that opens `libEGL`, `libGLESv2`, `libGL` (`libOpenGL`, `libGLX`), `libwayland-client`, `libwayland-cursor`, `libwayland-egl`, `libxkbcommon` or `libvulkan` while running (`dlopen` of `libEGL.so.1`) is answered with what is linked into it: link the set as well. Any other library or plugin opened while running is not there. Where none of `libGL`, `libEGL` and `libGLESv2` is linked, the program is told `this program is linked statically: it loads no shared library`: add `-lGL` or `-lEGL` (`-lGLESv2`) to what it links, even where it calls no function of them, as GLFW's examples do; `orivon-sdk build` warns where it sees such a program.

## The `linux` block

```json
{ "linux": { "program": "program/app.wasm", "args": [], "files": "program/share", "env": {}, "alone": [],
    "build": { "libs": ["gtk4"], "kind": "fork", "program": "app", "configure": ["-Dx=y"] } } }
```

| Key | What it is |
|---|---|
| `program` | The WebAssembly program; left out where the build makes it |
| `args`, `env` | What the program is started with |
| `files` | A folder of data the program reads, shipped with the site. The program starts in `/orivon/app` and finds the folder there under its own name: with `"files": "wad"`, `wad/game.wad` |
| `alone` | Patterns of files kept out of the packs, such as `["music/**"]` |
| `microphone` | `true` where the program records and the build does not see it, as in an SDL program ([sound](../packages/site/linux/docs/sound.md)) |
| `build` | `false`: nothing is built. `true` or left out: built where the folder has a build system and no `program` is written. An object says how: `libs` (sets), `kind` (`fork` or `eh`), `program`, `configure` (passed to your configure step) |

A dependency that no set holds is named and the build stops. `kind` is `fork` for C programs and C toolkits and `eh` for C++ with exceptions (Qt); every object of a program is one kind.

The site asks Orivon for a cross-origin isolated page, and for `fs` only where the program is given files. Both are printed when the manifest is written. Name a size with it, `capabilities.fs.quotaBytes` in orivon.json (1073741824 is 1 GiB), or a program writing in a loop can fill the person's disk: `build` and `check` say where none is named. For a site that people use already, name more than they keep: a person past the size can save nothing new. A program that reads the keyboard through `libxkbcommon`, linked with it or opened while it runs (`libxkbcommon.so.0`), is given one small file (the keyboard data, where it makes a keymap itself), and its site asks for `fs` too; one that only opens EGL's, Vulkan's or Wayland's libraries is not. A program given no files sees an empty folder in which it can make nothing: to look up a name answers `ENOENT`, to make one `EACCES`, even below `/tmp` and `/dev/shm`, so there is no POSIX shared memory and no gamepad; only devices with nothing stored, as `/dev/null`, `/dev/zero` and `/dev/urandom`, open. A program that needs either is given a folder, however small (`"files"`).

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

Meson takes no compiler from the environment: name the kit's cross file, `meson setup build --cross-file "$ORIVON_KIT/share/orivon.meson" -Dprefer_static=true`. Without it, Meson builds for your computer and says nothing.

| `orivon-sdk linux ...` | What it does |
|---|---|
| `setup [<set>...]` | Fetches the compiler, the fonts and data, and the sets named |
| `libs add <set>... [--from <folder\|url>]`, `libs list` | Adds sets of libraries, or lists them |
| `env`, `pkg-config <args>` | The variables a build needs; `pkg-config` over the added libraries |
| `data <set>... <folder>` | Copies what a set reads while running into your `files` folder |
| `record <address> [seconds]` | Opens a built site in Chromium (your project needs `playwright`) and writes `orivon-files-ahead.txt`: what a start opens, fetched ahead next time |
| `native` | Runs `make linux`, the same source for this computer |

## What is supported

The libraries are in [Linux programs: libraries](site-linux-libraries.md), and what behaves unlike Linux and the limits in [Linux programs: differences and limits](site-linux-differences.md).
