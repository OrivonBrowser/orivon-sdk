# Changelog

All notable changes to this repository are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.12.0] - 2027-01-02

Terminal programs under Bare are sites, native napi-rs packages work, and much of what an Electron or Node.js project
met as a failure now runs. A site is built on orivon-shim 0.17.4.

A command, a full-screen program or a service that runs under Bare in a terminal is a site, with no change of its code. It needs
`orivon-bare-wasm` 0.3.0.

### Added

- A package built with napi-rs works in a page where its `-wasm32-wasi` package is installed, at the parent package's
  version, and the site's manifest says `crossOriginIsolated`: `@node-rs/argon2`, `bcrypt`, `crc32`, `xxhash`, `snappy`,
  `image` and `oxc-parser` among them. A package with no such build, such as `@napi-rs/canvas`, still does not work.
- An audio worklet made from text (`audioWorklet.addModule` of a `blob:` address) runs, in a site of any framework and in an
  Electron app, a package's own among them (Tone.js, standardized-audio-context). Orivon's policy refused it. `build` and
  `start` put two scripts of orivon-shim in a site whose code may make one, and say so. An `import()` of a text and a
  `<script>` made from text stay refused.
- `sodium-native` in an Electron app's main process is answered by `sodium-javascript` where that is installed and no plugin
  gives the addon. It is slower and lacks some functions, which a warning says.
- `init` in a project whose `start` or `bin` runs one file with `bare`, and which serves no pages, writes the `terminal` block;
  `--kind` says whether it is a command, a full-screen program or a service (`docs/site-bare.md`). It stopped there before, asking
  for a port.
- The page of such a program: a terminal, a line for its arguments, `?args=` in the address, and a service in one tab at a time.
- For plugins: `app.terminal` and `terminals`, the module that gives a program a terminal (*provisional*).

### Changed

- With orivon-shim 0.17.4, a build asks its bundler to resolve far fewer imports, and in an Electron app that has its
  `package.json` among its files, `app.getVersion()` answers the version written there.
- The Node and Electron support report of `start` and `build` says what stops the app first, then each limitation once with
  what is lost and whether it can be lifted, then one line for each package. A function that only works another way loses
  nothing, so it is counted and not listed; `--full` still prints every use.
- `init` in a server project also reads the files its code names by `require.resolve`, such as its workers.

### Fixed

- SQLite starts by itself: a project that uses `node:sqlite` or `better-sqlite3` threw "the SQLite engine has not finished
  loading" at every call until it imported `orivon-shim/node/sqlite/ready`. A build of Vite, and `orivon-sdk`'s own, now put
  that ahead of the code. A webpack, esbuild or Next.js build of your own still needs the import.
- `fork(path.join(__dirname, 'child.js'))` works in a page: the script is bundled with what it imports, and the call is
  written with its address. It was reported as a path that could not be read, and the script was not bundled.
- `ws` as a server works in a page: code that asks for it is built with the package's Node build. `new WebSocketServer` failed
  at its first call. A no-build page that imports `ws`'s server or `better-sqlite3` is now bundled.
- In a Vite build, a package's `require` of a Node module gets the module itself, as Node gives it: `require('events')`
  answered an object that `new` refused.
- An `electron.vite.config.ts` or `vite.config.ts` of a package whose `package.json` has no `"type": "module"` is read, and one
  that uses `__dirname`: the main process was bundled without the values and the aliases it defines.
- Pictures, recordings, frames and workers an Electron app serves over a scheme of its own (`protocol.handle`) show in a page
  that has a `<meta>` policy written for Electron. The policy was asked about the address they arrive at in a tab, which it
  did not list, and refused each of them. The built page's policy now lists it, and `build` and `start` say what was added.
- A picture or a recording of the app's own files named by `file:` shows where the page's policy admits `file:`.

## [0.11.0] - 2027-01-02

An ordinary Node.js project is a site: with the plugin `orivon-node-wasm` in it, `orivon-sdk build` ships the project and
Node.js itself, and the visitor's tab runs it. A site is built on orivon-shim 0.17.4 as before, and with the compiler kit 0.4.3. A
site built before keeps working as it is, and is built again to gain from this. The libraries of Linux programs are those of
0.10.1.

### Added

- A Node.js project needs no page and no `orivon.json`: `npm install orivon-node-wasm`, then `npx orivon-sdk build` writes
  the site to `dist-orivon/`. A server, a command line, or a project whose framework runs its own server, Vite's among them.
- The template `node`: a Node.js server that runs in the tab (*provisional*).
- For plugins: `"orivon": { "runsProject": true }`, for one whose program is the project itself. Its pages are the site also
  where the project has a page, a framework or the sources of a Linux program of its own, unless `orivon.json` says what the
  site is made from (`docs/plugins.md`, Pages).

### Changed

- `init` in the folder of a server run with `node` names the plugin that makes it a site, where it said that none does. With
  the plugin installed it says that there is nothing to set up, and writes nothing. Where the folder also holds plain pages,
  they become the site as before, and `init` names the plugin beside that.
- Of two plugins that bring a page, one that runs the project is taken first, and `build` says which was.
- A WebAssembly program's memory grows in few large steps, as orivon-shim has it since 0.17.2: on Windows 512 MB took 19 seconds
  and take 0.2. A program a plugin brings that an older orivon-shim rewrote ahead, such as Java's or Bare's, is rewritten
  once more by `build` and `start`, since a page runs it as it is; so is one among the files of a Linux program. The plugin's
  files and modules then tell the new SHA-256, and the site's `SOURCE.txt` says what was done. A program whose SHA-256 the
  plugin's `SOURCE.txt` names is left as it is: Node.js, which grows its own memory so. After this update, build once in full
  before `build --no-run`: pages made by an earlier version name the program as it was.

### Fixed

- A site whose page reaches `child_process` carries the shell and the utilities of `orivon-shim` in `orivon-programs/`: a
  WebAssembly program that started `sh`, as `npm install` does, ended with `spawn sh ENOENT`. That holds for plain pages, a
  plugin's pages (Java's among them) and a Bare server, and adds 7 files and 1.16 MB to each such site, 380 KB of it a font. An
  Electron app does not carry them: its `spawn('sh')` runs without.

## [0.10.4] - 2027-01-02

Large Electron apps again: Ledger Wallet, ASGARDEX and ZenNotes build and open. A site is built on orivon-shim 0.17.4, with the
compiler kit 0.4.2 as before. What that version of the shim changes for an app:

- `app.getVersion()` is the version in the app's own `package.json`. A site's version may have four numbers, which
  `electron-updater` refuses.
- A large app builds in minutes: the bundler is asked where a package is once, not at each import. An `esbuild` installed in
  the project, or above it, is used in place of the WebAssembly build the SDK carries, and is many times faster.
- `require('electron')` in the main process has no `ipcRenderer`, by which `electron-store` up to 8.2 tells where it runs.
- Packages compiled with napi-rs run where their `-wasm32-wasi` half is installed.

### Added

- A picture, a font or a sound the main process, the preload or a process of an Electron app imports is given as a `data:`
  address. The build stopped with `No loader is configured for ".webp" files`.

### Changed

- The report of `start` and `build` marks a function that loses something `◐ partial`, where it said `≠ different`. What it
  marks `different` does the whole job another way.

## [0.10.3] - 2027-01-02

Large Electron apps: two things that stopped a build or an app's start, mended (ASGARDEX and Ledger Wallet met them). A site is
built on orivon-shim 0.17.0, with the compiler kit 0.4.2 as before.

### Fixed

- An Electron app with a package that loads a native addon as it starts, with nothing to catch the failure (`usb`, which
  Ledger's USB transport loads), starts: the package is given a stub, and only a use of the addon throws. The app stopped
  at its start with `a native addon was asked for, which a bundle does not hold`. A package that catches that failure and
  goes another way still gets it.
- `build` reads code nested thousands of parts deep, as a minified bundle writes it (`a=1,b=2,...`), where it stopped
  with `Maximum call stack size exceeded`. A file too deep for TypeScript's parser, thousands of `else if` or `?:` in one
  chain, is named with what is wrong with it.

## [0.10.2] - 2027-01-01

Electron apps: what real ones met, mended, and publishing that GitHub does by itself. A site is built on orivon-shim
0.17.0, with the compiler kit 0.4.2 as before. A site built before keeps working as it is, and is built again to gain from this.

### Added

- A `.wasm` file the main process, the preload or a process of an Electron app imports, such as a wasm-bindgen package's,
  is placed beside the bundle and instantiated before the code that imports it runs. Before, the build stopped with
  `No loader is configured for ".wasm" files`.
- `import.meta.glob` in the source of an Electron app is replaced by the files that match, by the app's own Vite, and a
  `?raw` import answers a file's text. Before, the app stopped at its start with `glob is not a function`.
- `release github-ipns` sets up publishing by GitHub, with a key kept online by GitHub: it asks first, sends the key to the
  repository as the secret `ORIVON_IPNS_KEY`, writes the workflow of orivon-publish and gives the `.zip` right away.
  `--pull-request` writes the workflow alone, for an app of somebody else.
- An `<iframe>` whose page is written in a `data:text/html` address runs its scripts: `build` moves the classic ones into
  files of the site and writes the page in `srcdoc`, sandboxed without `allow-same-origin`, so the frame still has no
  origin; a `csp` attribute or `<meta>` policy of the frame's is given `'self'` for scripts. `dev` does the same, and
  `preview` and `start` let that frame have `frame.<hash>.js` and no other file of yours (`docs/site-electron-source.md`).

### Changed

- `build` and `start` pack the files an Electron app reads by path without `electron.files` naming them: those its code
  names through constants and lists, and a copy of the app's `package.json` that holds what an installed app has. Only
  where the manifest declares `fs`. A file that may be private (settings, secrets, keys, a file git ignores, a read only
  an app that is not packaged makes), a name worked out as the app runs, and a file that is not there, are warnings at
  their line. `init` no longer asks for these entries.
- The record of `release ipns` takes the time in seconds as its sequence, or one above the last when that is greater, so that
  a release on this computer is not older than one GitHub made.

### Fixed

- A Vite or electron-vite config of an Electron app that reads `__dirname`, `__filename` or `import.meta.url` is read,
  since the app's own Vite or electron-vite now loads it. Before, its aliases and values were left out, and an import
  such as `@shared/...` did not resolve.
- A package whose `main` is UMD that hands `require` to its factory, such as `jsonc-parser`, is bundled from its
  `module` build in an Electron app. The app stopped at its start with `Dynamic require of "./impl/format" is not
  supported`.
- An Electron app's view of a `data:` address answers under `preview` and `start`, as it does once installed. Both
  refused the runtime script the view asks for, since a frame of no origin is to them another site. That one script,
  `orivon-electron/runtime.<hash>.js`, is now let through; every other file is refused as before.
- A site's `version` is held to the browser's rule: any count of numbers between dots (`2.0.9.1`, `1.2`), with an
  optional pre-release and build. A version of four numbers was refused. A number of
  more than nine digits, which was taken before, is refused now, as the browser refuses it.

## [0.10.1] - 2026-12-31

Programs written for Linux: what a person met in 0.10.0, mended. A site is built on orivon-shim 0.16.2 and with the
compiler kit 0.4.2. A site built before keeps working as it is, and is built again to gain from this. The sets `base`,
`libgl`, `sdl2` and `sdl3` are new; the others are those of 0.10.0. `libs add`, or the next build, takes the new ones.

### Fixed

- The window of a GTK 4 program fills the tab again. It was a small one in an empty tab, as that of any program that says at
  its start that it is not maximized.
- Games built with SDL 2 or SDL 3 find the files beside them again: `SDL_GetBasePath` named a folder that held the
  program alone.
- Video players and toolkits keep time: when a picture was shown, and when a key was pressed, was told on another clock
  than the program's own.
- A program no longer ends at its first window because the menus and pictures compiled into a library of its project were
  left out (Mousepad), or because it makes a keymap itself without GTK (imv).
- A dialog a program opens before its first window is no longer covered by it.
- Settings kept in a folder of the program's own below `~/.config` are there at the next visit (Galculator).
- GTK 4 shows what is composed with an input method while it is composed.
- A text editor that asks for a fixed-width font the site does not have gets one, not a proportional one.
- A program that a shell or a launcher starts from the site's files is given fonts, GTK's data and the keyboard data too.
- A program of a page that was left no longer writes over the clipboard.
- A graphics card lost while the display starts no longer leaves an empty tab.
- Desktop OpenGL: a program that links a shader program twice no longer ends with a segmentation fault, and assembly
  programs keep to their memory. A uniform given a value where it is declared, numbers written as `.5f` and `#if` on
  `__VERSION__` compile.
- GLUT: Shift, Ctrl and Alt, the wheel, held keys, and which window has the keyboard, as on Linux.
- Vulkan: a written array of images that a shader indexes by its own value is refused by that name, and a program that ends
  while the card works says no failure.
- The tool: projects with precompiled headers build, and so do a CMake project that names a library `SHARED`, a C program
  that links ICU with Meson, and a Makefile that builds by a `.DEFAULT` rule. A configure that stops is told its own
  reason, and a doubled variable or a program the build runs itself is told what to do, in the words its build system takes.
- The folder `linux.files` names comes beside what the build installed, no longer in its place.

### Added

- The `base` set has TurboJPEG's own API (`pkg-config libturbojpeg`).

### Changed

- A CMake or Meson project that makes several programs is asked to name one before it is compiled, not after.
- A precompiled header is put in front of each source as text, which is slower to compile.
- C++ needs no flag against the compiler's own tail calls any more: the kit 0.4.2 makes none. A kit of your own from 0.3.0
  to 0.4.1 is still told so by `build` and `linux env`.

## [0.10.0] - 2026-12-31

Programs written for Linux: what was left open after 0.8.0, mended. The libraries are built again with the compiler
kit 0.4.0, and a site is built on orivon-shim 0.16.1. A site built before keeps working as it is. A program linked
before with the OpenGL, Vulkan or desktop OpenGL libraries must be built again with the libraries of this release: the
page refuses a program of another version and says so. `libs add`, or the next build, takes the new sets.

### Added

- ICU has a set of its own, `icu`. SQLite, hunspell, utf8proc and libdecor are in the `base` set.
- Qt reads WebP pictures, and its network module lists the certificate-only TLS backend too.
- Vulkan: subgroup operations in compute and fragment shaders, where the graphics card has them.
- OpenGL ES: pictures in the BGRA order (`GL_EXT_texture_format_BGRA8888`, `GL_EXT_read_format_bgra`), and of one and
  two channels by their unsized names (`GL_EXT_texture_rg`).
- Desktop OpenGL: whole 3D textures, feedback mode, pixel maps, pixel transfer on draws and reads, `##` in a shader's
  macros, and different stencil values for front and back faces.
- One program may draw with OpenGL or Vulkan from eight processes at once.

### Changed

- `build` and `check` say where a site asks for files and names no size for them (`fs.quotaBytes`): a program in a loop
  could fill the person's disk. No size is put in by itself.
- A program that only opens the libraries of EGL, Vulkan or Wayland by name no longer makes its site ask to store files:
  only one that reads the keyboard through `libxkbcommon` does. A program that saves files and has no `files` folder
  needs one, or `fs` under `capabilities` in `orivon.json`.
- A site carries the descriptions of the settings schemas, so a settings editor can show them.
- The page's sound clock sleeps after five seconds of silence instead of half a second, so a short sound is not cut.
- The page says that a program is loading until its first window is on the screen.
- C++ is built without tail calls of the compiler's own (`build` and `linux env` set `CCC_OVERRIDE_OPTIONS`): the compiler
  of kit 0.4.0 makes them where a struct is handed on by value too, and the struct is then read as rubbish. A build that
  calls the kit with neither needs `-fno-optimize-sibling-calls` in its C++ flags. Coroutines keep their tail calls.

### Fixed

- OpenGL: two threads that change the same objects, or a count past its array, no longer end the program. Each kind of
  object has names of its own. A multisampled window shows what is drawn. A texture keeps its swizzle in the functions
  of a shader. A program may start and end EGL as often as it likes. After the graphics card was lost, the page says so.
- Desktop OpenGL: nested and named display lists, sizes of mipmap levels, compressed 3D images, the light of a curved
  surface, and what a GLUT program is told about its window.
- Vulkan: an image bound that is not what the shader declares, a shader module of no code, and a copy of a part of a
  depth, stencil or multisampled image no longer cost the device. Queries count over every pass. Every layer of a
  framebuffer is cleared. Early fragment tests come before the shader. What a program writes to coherent memory while a
  copy runs beside it stays. Two stages that say otherwise about a value are linked, and very many indirect draws are fast.
- X11: a block of memory the server freed twice at every start, and the keymap of a US keyboard compiled anew at every
  start, which cost about two seconds.
- GTK: a new window is drawn in use from its first picture, GTK 3 follows high contrast, and a committed
  text no longer overtakes the keys typed before it.
- Qt: a text of an input method no longer overtakes the keys typed before it, and the window colours follow a light or
  dark switch while the program runs.
- Letters drawn for an LCD screen are those of Ubuntu's FreeType.
- A key typed with AltGr where the person's layout has nothing there types nothing.
- The tool: a CMake program outside the build folder is found; a build that called this computer's compiler, a program
  that forks in the `eh` build and one that opens libGL or libEGL with none linked are told what to do; a site built by
  one checkout of the SDK is previewed by another; `pack --kubo` says why `ipfs` did not start; and the first visit to a
  server that does not compress no longer fetches a part of the program twice.
- A tab resized while a program made its first picture is told to the program, which kept the old size before.
- A Meson project may ask for C17 or C++20: it was told that the compiler had neither.
- A CMake project that asks for TIFF is configured by CMake 3.31 and later too, where JPEG was said to be missing, and
  what a static libtiff needs is linked with it.
- A program held up for a moment (a busy computer) no longer writes a third of a second or more of sound too much.
- GTK 3 loads its theme once, and a program's own theme is no longer drawn under Adwaita.
- Vulkan: a shader may ask how long a texel buffer is, and one with a storage texel buffer is refused by that name.

## [0.9.0] - 2026-12-30

A site is built on orivon-shim 0.15.0, where every part of the page "Supported WASIX functions" was run in a tab and
what differed from Linux was mended. A site built before keeps working as it is, and is built again to gain from it.
The compiler kit and the libraries of 0.8.0 stay: no program has to be linked again.

### Changed

- A file the site ships is read-only to its programs, as a file of the system is: a program copies it before it changes it.
- `child.kill('SIGKILL')` ends that one program; `process.kill(-child.pid, 'SIGKILL')` ends its children too.
- A program that connects to this computer's own ports needs `localhost:*` among the site's permissions: `*:*` does not
  cover them.
- The host's words about a program are in the page's console, no longer among what the program prints.

### Fixed

- Java programs and programs written for Linux: a tab that starts many threads refuses the next one instead of ending;
  programs that have ended give their memory back; the clock no longer goes back.
- A window program can start itself again by its own name, as GLib's tests, GTK's and "New Window" of many programs do.
- X programs: a button pressed after the pointer had left the window works.
- A site that was refused its files says so, and does not start the program.
- The Japanese Zenkaku/Hankaku key types nothing instead of a backquote.
- DejaVu Sans is listed once.
- GTK's print dialog says that printing is not possible in a tab.

## [0.8.0] - 2026-12-29

A site built with 0.6 or 0.7 keeps working as it is. A program linked before with the OpenGL, Vulkan or desktop
OpenGL libraries must be built again with the libraries of this release: the page refuses a program of another
version and says so.

### Added

- SDL 2 and SDL 3 offer a desktop OpenGL context and the `opengl` renderer where the program also links libGL.
- A program that opens `libGL`, `libEGL`, `libGLESv2`, a Wayland client library or `libxkbcommon` by name (GLFW,
  glad's loader) is answered with what is linked into it.
- An X window and a Wayland window of one page are both shown.

### Changed

- A program that opens libraries by name while it runs is given the site's file storage, so its site asks for it.

### Fixed

- Vulkan: draws, dispatches, copies and queries that lost the device or were never freed; a buffer read and written in
  one pass; a pipeline used with other colour formats; a shader whose storage block is only read. Memory past what one
  program gets is refused with `VK_ERROR_OUT_OF_DEVICE_MEMORY` and the device goes on.
- OpenGL: desktop OpenGL draws much more of what Mesa draws: texture formats and levels, combiners, the attribute
  stack, display lists, polygon modes, point sprites, and GLSL 1.20 programs with shadow samplers, non-square matrices
  and uniform arrays. `eglChooseConfig` matches the attributes asked for.
- Windows and input: drag and drop into a window, a key held before a drag, subsurfaces, a lock that has ended, and a
  hidden tab that is resized.
- X11: named bitmaps are found, and two displays of one page no longer share an X display.
- GTK: a GTK 3 `GtkGLArea` gets a context, a GTK 4 program links with libEGL, and SVG pictures are read.
- SDL: the GPU API with read-only storage textures, and pictures and fonts of the add-on libraries.
- Session: a refused notification runs no timer, and a page shown without the keyboard takes no focus.
- The tool: `pkg-config` puts desktop OpenGL first, a CMake project that loads Vulkan through SDL gets the driver, a
  copied build follows the developer's changes, and `init` says when a project asks for Qt 5 or GTK 2.

## [0.7.0] - 2026-12-29

### Added

- `init` in an Electron app makes `electron.start` where no script of `package.json` serves the page alone and the config that writes
  the page says for certain how to: `vite`, `webpack serve` or `orivon.start.mjs`, a script written beside `orivon.json` for
  electron-vite and for `vite-plugin-electron`. It makes `electron.build` too where the only build script packages the app
  (`docs/site-init.md`).
- `start` says what to try when a `start` written in `orivon.json` does not work: `build` alone, or a script that only serves the page.

### Fixed

- `init` finds the page of most Electron apps. It follows main's code through the app's own files, reads electron-vite, Electron
  Forge, Rspack, Create React App, Angular, Vue's command line, Nextron, React Router, Quasar, electron-webpack and Parcel as well as
  webpack and Vite, takes the page an app serves over a scheme of its own, and tells the first window's page from a splash or a
  settings window's.
- `init` finds a main process no config names, by what its code does, and an app whose `main` is in the `package.json` it is packaged with.
- `init` no longer takes a test, a lint or a release script for the build, nor a dev script whose Vite config starts Electron for the start.

### Synced from Orivon

- Synced the documentation pages the conformance tests read from the docs checkout at 2a0387da9

## [0.6.0] - 2026-12-29

### Added

- Programs written for Linux with a window open in a Web3site, from unmodified source, with nothing to install but `orivon-sdk`:
  Wayland, X11, GTK 3 and 4, Qt 6, SDL 2 and 3, OpenGL and Vulkan. In the folder of a Meson, CMake, qmake, configure or make project
  (or of one `.wasm`), `init` writes a `linux` block and installs; `start` builds the program, and again on a save; `build` makes the
  site; `check` reads the block (`docs/site-linux.md`, `docs/site-linux-libraries.md`). They need Orivon 0.2.1 or newer.
- `orivon-sdk linux setup|libs|env|pkg-config|data|record|native`, for a build of one's own.
- `orivon-sdk/linux`: `openDisplay`, for a project with a page of its own.
- The templates `linux-wayland`, `linux-opengl`, `linux-gtk4`, `linux-sdl3` and `linux-qt6`.
- The compiler and the libraries are fetched when a build first needs them, from the GitHub releases of `orivon-shim` and of this
  repository, each checked against its SHA-256 in the package. The release holds the source of the LGPL and GPL ones too.

## [0.5.0] - 2026-12-29

### Added

- `orivon-jvm-wasm`, a plugin in a repository of its own, runs a Java program in a site. In a folder that holds a `.jar`, a
  `pom.xml` or a Gradle build, `init` says how to install it, then lets it start the project (`docs/plugins.md`).
- The templates `java-console` and `java-server`.
- For plugins, *provisional*: `wraps`, a module that stands in front of a Node module; `"orivon": { "pages" }`, the pages of a
  project that has none; and `"orivon": { "init" }`, a plugin that starts a project (`docs/plugins.md`).

### Changed

- `orivon-shim` 0.14.1, over 0.12.1. A WebAssembly program may run code it writes, a page may serve one a socket and input devices, and the
  files a site ships are read at their paths. Many repairs, several of them for security: build a site again to get them.

### Fixed

- A program with threads no longer ends by itself on a computer with an ARM processor, recent Macs among them (`orivon-shim` 0.14.1).

### Synced from Orivon

- Synced the documentation pages the conformance tests read from the docs checkout at 98a182691

## [0.4.2] - 2026-12-28

### Changed

- A site may be of any size, as Orivon 0.2.1 has it: `build`, `hash`, `check` and `pack` no longer refuse one over 512 MiB. `check` says of one that large that an Orivon before 0.2.1
  refuses it. One file still holds 64 MiB at most and a site 4,096 files; a package of `release ipns` holds 1 GiB.
- `hash` and `pack` read a site a file at a time, so they no longer need several times its size in memory.

### Synced from Orivon

- Synced from Orivon at 565b3edd3 (no release)

## [0.4.1] - 2026-12-28

### Changed

- The shim is `orivon-shim` 0.12.1: what a WebAssembly program with threads stores in a file it mapped is no longer lost when the file is written back at that moment.

## [0.4.0] - 2026-12-27

### Added

- `orivon-sdk release ipns`: builds and packs a site, signs an IPNS record for it and writes one `.orivon-console.zip` to upload, in `orivon-release/`. The IPNS key is made
  on the first run and kept in `~/.orivon/ipns`, outside the project (`ORIVON_KEYS_DIR` names another folder); `orivon.json` takes its name as `ipns`.

## [0.3.0] - 2026-12-26

### Added

- A project that is a server with its own web pages, one whose `start` runs a file with `bare`, opens in Orivon as a site: `init` writes the `server` block of
  `orivon.json`, and `start`, `build` and `check` make a page that starts the server through a plugin and shows what it serves (`docs/site-server.md`).
- For plugins: `app.server` and `servers` in the answer of `setup`, with the types `ServerStart` and `RunningServer`.

### Fixed

- The SDK's own bundler builds where a project has put another package under the name `buffer`.

## [0.2.1] - 2026-12-25

The same command and libraries as 0.2.0, and the first version GitHub publishes: npm shows the commit and the workflow each package came from.

### Changed

- A GitHub release publishes the packages, through npm's trusted publishing: no npm token is stored, every version carries provenance, and `release.yml` runs
  CI on the tag and publishes only one on `main`. Started by hand on a tag it checks that tag and publishes nothing.
- `check:published` accepts a sync of a commit that is not public while `PRE-RELEASE.md` is in the tree, and refuses that page once every synced commit is public.

## [0.2.0] - 2026-12-25

The packages have new names: `@orivon/...` became `orivon-...`, so install the new one.

### Added

- Plugins (`docs/plugins.md`): a package listed in the project's `package.json` that names one is found, and may replace
  imports, defer add-ons, add manifest keys and ship files under `orivon-plugins/<name>/` of the site; `orivon-sdk/plugin`
  holds its types. `orivon.json` turns one off or gives it options under `plugins`. Detection does not follow an
  import a plugin replaces: the module in its place is covered by the plugin's `manifest`. `build`, `check` and `start` print each
  value a plugin adds, a list being the plugin's entries and `orivon.json`'s together; an answer the SDK refuses is a
  problem that names the plugin, and a site's own `orivon-plugins/` folder is refused.
- `check` and `build` accept `capabilities.net.udp.sendLan`, the ports on the devices of the person's own home, and a listing
  names its grant `udp.send.lan`. No released Orivon knows this key yet, and one that does not refuses the whole manifest: leave it
  out of a site for them.
- `check` and `build` accept what Orivon 0.1.2 reads that they refused: `capabilities.resources` and
  `capabilities.net.udp.discovery`. The types and `orivon-site` hold its functions: multicast on a UDP socket, DNS records,
  more of `orivon.fs`, folder watching and tab progress.
- `check` and `build` stop at a value under `capabilities` whose shape Orivon refuses the whole manifest for, at its line and
  with the right form: `"fs": true` where it reads `{}`, an empty list, a block that names nothing.
- A Pear desktop app's Bare workers run as WebAssembly with the plugin `orivon-bare-wasm` (provisional), which also asks for the UDP a
  worker on Hyperswarm needs.
- The template `pear-desktop` is a Pear desktop app, and `init` writes a template of the new kind `desktop` with no `hash`,
  since nothing is built yet.
- An `orivon-sdk` installed from npm says when npm holds a newer version of it: every command opens with one line on standard error,
  such as `orivon-sdk 0.2.0 is on npm and this is 0.1.0: run npm install orivon-sdk@latest to update`, whose command follows
  the install (a project's package manager from its lock file, npx, or the global install of npm, pnpm, Bun or Yarn). It asks the registry's
  `dist-tags` at most once a day, waits 1.5 seconds at most, and keeps the answer in `orivon-sdk/update-check.json` of the user's cache
  folder. It never asks from a clone, when standard error is not a terminal, in CI, or with
  `ORIVON_SDK_NO_UPDATE_CHECK` or `NO_UPDATE_NOTIFIER` set, and prints only a plain version. `docs/versioning.md` says so in
  "Updating the SDK", and `SECURITY.md` names the request.
- The visitor page, which meets a visitor whose browser is not Orivon, invites them to the site itself: its background picture behind a card with its icon,
  "You've been invited to open", its title, its description and the name Orivon would open. `orivon.json`'s `gate` takes `title` and `description` (one line,
  at most 80 and 300 characters) and `icon` and `background` (picture files of the project: `png`, `jpg`, `jpeg`, `webp`, `avif`, `gif` or `svg`). `check`
  and `build` refuse a picture that is no file of the project and warn of one over 1 MiB. `init` writes the four from the project's own title, description
  and icon where it has them, and keeps the two pictures in `.orivon/visitor-page/`, which git keeps: a `.gitignore` line that ignores `.orivon/` whole
  becomes `.orivon/*` and `!.orivon/visitor-page/`. `orivon-site`'s `gate/` holds seven files, the new default icon and background picture among them, and
  `docs/visitor-page-site.md` lists the markup for a stylesheet of your own.

### Synced from Orivon

- Synced from Orivon at ba93eb265 (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at 48db384d4
- Synced from Orivon at 2877c55df (no release)
- Synced from Orivon at 0788d9210 (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at 3688d1255
- Synced the documentation pages the conformance tests read from the docs checkout at b75467cd8

### Changed

- Every package is named `orivon-<item>`, with no scope: `orivon-contracts`, `orivon-standards`, `orivon-integration` and `orivon-site`. The code of the
  command is `orivon-cli`; you still install `orivon-sdk` and run `orivon-sdk`. A project that imports one of them by name changes the name.
- The shim is `orivon-shim` 0.12.0 (0.1.0 used `@orivon/shim` 0.2.0). `orivon-sdk/node/` holds more of Node's module names (`cluster`, `repl` and
  `stream/consumers` among them), synchronous `fs` calls work on a path the person picked, a window an Electron app opens later is painted, and a
  `data:` page has its own origin.
- The visitor page looks different: one dark design. "Download Orivon" on a computer starts the newest installer and the visitor stays on the page,
  which says what to do next; a phone, a tablet and a system the page cannot tell go to the download page. "Continue in this browser" has "It may
  not work here." under it. The page asks dark-mode extensions such as Dark Reader to leave it as drawn.
- A permission for every host (`*:*`, or `*` with a port) reads as reaching any public address, not "this server".
- The frozen CIDs of the templates that carry the visitor page change.
- The README is about Web3sites; integrations, experimental in this SDK, have their own page, `INTEGRATIONS.md`.

### Fixed

- `start` and `preview` send the two headers of an isolated site where the manifest says `crossOriginIsolated`, so a Worker starts there as it does once
  the site is published.
- `check` answers at once for an integration's icon that holds many comments: such a file could hold it for hours.
- A source map kept with `keepSourceMaps` names no folder of your computer where `orivon-shim` or a package lies on another drive of Windows.

## [0.1.0] - 2026-12-18

### Added

- `build` bundles each script a component starts with `child_process.fork` for Orivon, as it bundles a page's own scripts: one ES module that holds what the script imports (Node's modules by the
  shim's, a package by its own files, a file beside it), written at the address the fork names. A path (`fork('/child.js')`) is the file of the public folder, or of the site's own folder where the
  output holds none, which the bundle replaces; a URL (`fork(new URL('./child.js', import.meta.url))`) is the asset the framework's build emitted for the file, found as the output's script file whose
  bytes are the script's, which the bundle replaces under the asset's own name. The scripts a script forks are bundled too. A Node module the shim has none for (`cluster`, for one) stops the build, naming
  the module and the line of the script that imports it, before the out folder is replaced; a package that loads one gets the stand-in that throws when it is required, as a page's does, with a warning. The
  manifest's `assets` and the site's hash follow the bundled file, and `build` prints a line that counts the scripts it bundled. A URL no file of the output matches (a framework that gives the asset
  other bytes) is left as the build wrote it, with a warning at the fork. Before, the script was shipped as the framework copied it, so one that imported `node:fs` or a package did not run in the Worker the
  shim starts it in, and the pages did not say a developer must bundle it. A bundled script has no source map. The Web3sites page says so in one sentence, and one row holds it. Detection lists the
  scripts it read (`Detection.forks`: the file, the address the fork writes for it, and the fork that starts it), which `build` and `start` bundle.
- `start` answers the address a script a component forks names with the script bundled, as `build` ships it, behind the proxy that is in front of the project's dev server: the path a fork writes, and the
  script a URL beside the code names where the dev server serves a file under its own path (Vite's, and a site of plain pages: `/src/child.js` for `src/child.js`). The bundle is made when the address is
  first asked for and again once the script, or a file it imports, has changed. A script that cannot be bundled is answered with the reason (a 500) and said at the terminal once. A URL beside the code in a
  project whose dev server gives the script another address (Next's, a framework run by its own command) is said once and left to that server; `build` bundles it all the same.
- Detection declares `fs` for a use of `orivon.fs`, the page's own files (`window.orivon.fs`, `globalThis.orivon.fs`, `self.orivon.fs`, `orivon.fs`, and the object `getOrivon()` gives), as it does for Node's
  `fs`, in the page's code and in a script a component forks. Before, a script that wrote its files through `orivon.fs` declared no `fs`: nobody was asked, and the first call was refused.
- `start` and `build` follow a script a component starts with `child_process.fork`, written as a path (`fork('/child.js')`) or as `new URL('./child.js', import.meta.url)`, into the
  script and what it imports: what they use is a permission of the site, as the component's own code is, so the Permissions block names it at the script's line and says which line
  forks it (`keep files in a private folder, in a script that src/App.tsx:4 forks`), and the manifest declares it. A path counts from the site's root, which is the public folder of a
  project a framework builds (`public/`, SvelteKit's and Gatsby's `static/`; `react`, `vue` and `svelte` are Vite's) or the folder of a site of plain pages, and a URL is the file beside the
  code that writes it. A script whose path the code builds as it runs, whose file the project does not hold, or that stands outside the public folder, which the build does not copy, is a
  warning at the line of the fork, the seventh row of what the Web3sites page says detection cannot see. Before, what the script used was not seen: a build whose component forked a script
  that writes a file declared no `fs`, nobody was asked, and the write was refused. `build` lists the script among the manifest's assets whichever form names it (a file of
  the public folder, or the file a URL names, which Vite emits as an asset under its hash), and bundles it, as the first entry below says. Only the component's own code is followed: a fork in a package, in the main
  file or in a process of an Electron app is not, and neither are `spawn` and `execFile` of `process.execPath`, which the shim does not run a script with. The Web3sites page says the first
  two sentences, and two rows hold them. 431 rows before, 435 after, none expected to fail.
- `start` and `build` follow a plain variable that the code declares empty (`let server`, `let server = null`, `undefined` or `void 0`) and gives a server or a socket later with `=`, `||=` or
  `??=`, wherever in the file the assignment stands (a callback, another function than the one that listens), in a script, a React, Vue or Svelte component alike: the Permissions block names
  the listen, as it does for a variable given its server where it is declared. Before, the `null` won over the assignments, so such a variable declared nothing. A variable that also holds a
  value the reader cannot tell (a value a function returns, another kind of server, a name that is not one), or is written some other way (`+=`, `++`, a destructuring, a `for` loop's target,
  a second `var` of the name), is not followed; nor is one the code never gives a value in the file, and a name the markup of a component binds is followed as if unbound. A variable declared
  with a server is followed as before, whatever it is given later. A Svelte `$state` is read the same way and in the same place.
- `start` and `build` follow a server or a socket that a Svelte 5 component keeps in `$state` or `$state.raw`, as they follow one in a plain variable: `let server = $state(null)`,
  then `server = http.createServer(...)` and `server.listen(8080)`, or the server given to `$state(...)` itself, in a `.svelte` component and in a `.svelte.ts` or `.svelte.js` module,
  and a field a class gives `$state` (`socket = $state(null)`, then `this.socket = new net.Socket()` and `this.socket.connect(...)`). The Permissions block names the line of the `listen`
  or `connect` and the manifest declares the port. Before, a component written that way got an empty manifest, nobody was asked, and `listen` was refused. A variable is followed when every
  value the file gives it, `null` and `undefined` aside, is the one made server or socket (`=`, `||=` and `??=` assign). Not followed: a value a function returns, a copy `$state.snapshot`
  makes, a variable that also holds something that is no server, a variable the code writes with another operator, with `++` or by destructuring, and `$state` in a file Svelte reads no runes
  in. One row of the conformance suite holds the Frameworks page's Svelte section against detection (the first example with its server in a `$state` or a `$state.raw` declares port 8080 in
  TypeScript and in JavaScript, and its Permissions block names the line of the listen). 431 rows before, 432 after, none expected to fail.
- `start` and `build` follow a server or a socket that a component keeps in a Vue `ref` or `shallowRef` (`x.value`) or in a React `useRef` (`x.current`), as they
  follow one in a plain variable: the cell given the server (`shallowRef(http.createServer(...))`, or a name that holds it) and the cell the mount hook assigns it to
  are each read at the line of the `listen` or `connect`, so the Permissions block names it and the manifest declares the port. Before, a Vue component that held its
  server in a `shallowRef`, as the Frameworks page advises, or in a `ref`, got an empty manifest, nobody was asked, and `listen` was refused. A cell declared `const`
  is followed in a component whose template binds names; the cell is known by an import from `vue` or `react`, a `require` of either, or the name Nuxt imports for
  `ref` and `shallowRef`. Not followed: a value `reactive` wraps, a cell a function makes or is given, a server a function returns, a cell read by its name in a
  template, and a `let` cell that the code gives another value or a template may bind. One row of the conformance suite holds the Frameworks page's advice of a plain
  variable or `shallowRef` for a server against detection (the first example with its server in a `shallowRef` declares port 8080 and its Permissions block names the
  line of the listen). 423 rows before, 424 after, none expected to fail.
- The conformance suite holds the Web3sites page's sentence that the main file runs in the page, which now says `main.cjs` for a project `init --desktop` wrote where it
  said `main.js` (one row: the `orivon.json` that `init --desktop` writes names `main.cjs`, and `build` of an Electron project whose main file ends `.cjs` puts it in the
  site, where the boot loads before the page's own script). The row of the sentence that `note.txt` is written to a folder that belongs to the site holds that the
  project `init --desktop` wrote has a name, which names the desktop app's folder. The page is synced from the docs checkout again. 424 rows before, 425 after, none
  expected to fail.

- `init` in a folder that holds no project gives the new project a `name` in its `package.json`: the folder's name in lowercase, each run of characters other than letters and
  digits made one hyphen, none at either end, cut at the 214 characters npm takes (`My Site` is `my-site`), and said in one line. Where nothing is left of the folder's name, or
  it is the name of a module of Node (`http`), under which npm takes no new package, the name is `web3site` and the line says to write one of your own; a name the rule gives is lowercase, URL-safe and no module of Node, which
  is what npm takes for a new package, and a test holds it for a list of folders. A `package.json` that has no name, as `npm install orivon-sdk` leaves it, is named too, and a name it has is kept. A site built
  from the project keeps the `id` the folder gave (the manifest takes the package's name before the folder's, and the rule is the one the id is made by), and its `name`, the one
  people read, is the package's name where it was the folder's as it is written: a folder called `My Site` gave a site named `My Site`, and gives one named `my-site` (a
  `productName` in `package.json` still comes first); the folder `http`, or one with no letter or digit in its name, gives the id `web3site`. `docs/site-init.md` says the rule.

- `init --desktop` gives the project a `name` in its `package.json` when it has none: the folder's name as `init` in a new folder gives it, listed among the keys it adds
  (`added to package.json: name, main, ...`) and said in one line (`named the project notes-app in package.json, after this folder`); `--dry-run` says `would name`, in a folder
  that holds a project and in a new one, and writes nothing. A name the project has is kept and not mentioned. Without a name Electron names the desktop app `Electron` and keeps
  its files, the second example's `note.txt` among them, in `~/.config/Electron` on Linux, the folder every Electron app without a name shares; the folder is now
  `~/.config/<name>`. The stand-in test of the main file (`desktop-main.test.ts`) shows the folder it works in under the name `init --desktop` wrote (`notes-app`) and under
  `Electron` for a package.json that names none, and the row of the Web3sites page's sentence that `note.txt` is written to a folder that belongs to the site holds the name
  too. `docs/site-desktop.md` says what the file adds and which folder the name gives.

- The conformance suite holds the Frameworks page's sentence that a page that imports a Node or Electron module stops `build` and `start` without the plugin line, with a
  problem that names the line to add (one row: SvelteKit's config with no `plugins: [orivon()]` ends both with exit 1 before the command runs, and the same project whose page
  imports no Node module builds), and the row of the Web3sites page's sentence that `start` and `build` read your code now runs over the fixtures of React Router, Gatsby,
  Create React App and Parcel as well as the three before, so it holds for every framework the Frameworks page names. The pages the suite reads are synced from the docs
  checkout again, with the Frameworks page's sentence. 422 rows before, 423 after, none expected to fail.

- `start` and `build` read the source of a React Router, a Gatsby, a Create React App and a Parcel project for the permissions its code needs, as they read the other
  frameworks, so the sentence of the Web3sites page that they read your code and write the manifest holds for every framework the Frameworks page names. React Router
  is read from `root` and `entry.client` of its app folder (`app/`, or the `appDirectory` of `react-router.config`) and from each route module `routes.ts` names (the
  file is parsed and never run: `route`, `index`, `layout`, `prefix` and `flatRoutes`, through an array, a name the file declares, `satisfies`, `as`, `!` and `await`);
  a route module is read as React Router's client build has it, without its `loader`, `action`, `middleware` and `headers` and without the imports and helpers only they
  used, and `entry.server`, the routes file, the config and a `.server` module are never read. A route that is not a file name written out, or an option of `flatRoutes`
  other than `rootDirectory`, would take running `routes.ts` to know: the project is left unread, with one warning at that line. Gatsby is read from every code file of
  `src/` and from `gatsby-browser` (the project's and each local plugin's), not from `gatsby-config`, `gatsby-node`, `gatsby-ssr`, `src/api/`, `src/html`, a test or a
  declaration, and a page or a template is read without its `getServerData` and `config`. Create React App is read from `src/index`, in the order `react-scripts` tries
  its extensions, and what it imports. Parcel is read from the files its build command names, else the `source` of `package.json` and of each target; a pattern such as
  `src/*.html` is not expanded, and leaves the project unread, with a warning at the line that writes it. The warning that detection does not read a framework is gone:
  no framework of the table is left unread. One fixture of each framework holds the page's first example (a Node HTTP server, as a React component) and the Permissions
  block it gives.

- The conformance suite holds the Web3sites page's sentence that `start` and `build` read your code and write the manifest, for a Nuxt, an Astro and an Angular project as
  for the others (one row: the first example, written as each framework writes a page, gives `net.tcp.listen.local 8080` in the manifest and the Permissions block at its
  own file and line); the Frameworks page's sentence that the commands of a SvelteKit, a Nuxt and an Astro project stop before they run when the config lacks
  `plugins: [orivon()]` (one row); that `start` prints the page's ready line for every framework (one row); and that Astro needs nothing set where an AI agent runs `start`
  (one row). 408 rows before, 412 after, none expected to fail.

- `build` and `start` of a SvelteKit, a Nuxt or an Astro project run by its own commands stop before the command runs, with one problem, when the project's own code
  imports a Node or Electron module and its config does not use the plugin of `orivon-sdk/vite`: Vite writes an empty module for the import, `build` ended 0, and
  the page broke where it used the import. The problem names the config (`vite.config`, `nuxt.config`, `astro.config`), the line where the plugin goes (the
  `plugins` or the `vite` option, else the object the file exports) and the line to add, as the Next.js check does. The config is read as text, parsed and never
  run: it imports `orivon` from `orivon-sdk/vite` (an import, a `require` or an `import()`, under any name) and calls it. A config that loads a file of the project
  is not asked, nor is a run with `--no-run`. One fixture of each framework has the line and one has not.

- `start` and `build` read the source of a Nuxt, an Astro and an Angular project for the permissions its code needs, as they read a Vite, a SvelteKit or a
  Next.js one, and the Permissions block names the file and line in each. Nuxt is read from every code file of its source folder (`app/`, the `srcDir` of
  `nuxt.config`, or the project folder when it has no `app/`), since Nuxt imports a component, a composable and a plugin by the folder it stands in, and not from
  `server/`, a `.server` file, a module or a test. Astro is read from each `<script>` of each `.astro` file, and from the component a file hydrates with a
  `client:` directive; its frontmatter runs only while the site is built, so a Node import there adds no permission. Angular is read from the file `angular.json`
  names as each project's `browser` or `main`, `src/main.ts` when it names none. The warning that detection does not read a framework stays for React Router,
  Gatsby, Create React App and Parcel. One fixture of each framework holds the page's first example (a Node HTTP server) and the Permissions block it gives.

- The conformance suite holds the Web3sites page's sentence that Orivon picks a port 0 inside the ranges you declare (two rows: code that listens and binds on
  port 0, on this device and on every interface, beside a list under `net.tcp.listen` and `net.udp.bind` gives a manifest of the file's ports and no
  free range; the free range `49152-65535` is held where the file writes no port there, an empty list included) and the Frameworks page's module-level server,
  whose block now accepts its own hot update so that Vite runs its `dispose` (one row: Vite's module graph holds `src/server.ts` as self-accepting, and does
  not for the block without its `accept` line). 405 rows before, 408 after, none expected to fail. The pages the suite reads are synced from the docs checkout
  again, with the Frameworks page's `accept` line.

- The conformance suite holds the sentence of Orivon functions about `orivon.askCrypto` against the contract synced from Orivon at 9c7675f1f: it answers the
  crypto standards the browser has an integration for, whichever account the person has connected and when none is. 405 rows, one expected to fail.
- The conformance suite holds nine more rows for the sentences of the Build pages that said more than the code does and now say what it does: a Node module that
  Supported functions lists as missing whole fails the build; the asynchronous `fs` calls read and write a path the person picked, and the synchronous ones throw
  `ENOSYS`; `orivon.fetch` and the `fetch` permission read public addresses only (this computer, the local network, an address with a user name or password and a
  port other than the scheme's own are refused, as the contract of `orivon.fetch` says); and what Unsupported and Different mean, in the report's list of levels and
  in the table's legend. The row of `askCrypto` that held an older sentence of the contract left with that sentence. 396 rows before, 404 after, one expected to
  fail. Nothing under `src/` or `templates/` changed.
- The conformance suite holds twenty-five more sentences of the five Build pages that no row held, each against the SDK, a contract or the shim: a wildcard in
  a network pattern never reaches this computer or a private address (a server the code connects to there stays beside `*:*`, a range or a `*.` host; the
  `check` half is a row that expects to fail, since `check` takes a `*` host for any address); the questions `init` asks and what answers them with no terminal; the
  `electron` types of a project set up by hand; detection reading the code and never running it; the shim's bind scope; `shell.trashItem`; what the contracts
  say of `orivon.fetch`, `askCrypto`, `askAddress` and `askAddresses`; a font under 16 KiB with Vite; a Next project with no commit; and, for an Electron app,
  the page `init` names by hand for an app's own scheme, a second window or process it never writes, a page read for Node, a first build that declares what
  every later one does, a socket kept on a property, the files `build` does not name, and the SQLite key a process needs. 371 rows before, 396 after, one
  expected to fail. Nothing under `src/` or `templates/` changed.
- The conformance suite holds the new sentences of Port an app about FreeTube: its `orivon.json` lists the two hosts YouTube's answers name
  (`i.ytimg.com`, `yt3.ggpht.com`) and the manifest holds them with the three its code writes (`www.youtube.com`, `api.github.com`,
  `api.invidious.io`), which the sentence names; the page of its `WebContentsView` is, in Orivon, a frame of the tab at the Web3site's address
  (the shim's `support.json` row says so); and `*.googlevideo.com:443` and `www.google.com:443`, which the page says change nothing, are
  permissions a manifest declares. The Supported functions page's `WebContentsView` sentence is a frame of the tab, not a page of its own: its row
  and its report-line row are re-pinned to the shim's new rows, one row is new (a `data:` page has the Web3site's address and origin, what
  `baseURLForDataURL` sets and which `webPreferences` are read), and the `setUserAgent` row names a view's page. 366 rows before, 370 after,
  none expected to fail. The pages the suite reads are synced from the docs checkout again, with the support table's `shell.trashItem` row.
- The conformance suite holds the Web3sites page's sentence that a wildcard never reaches a reserved port: one new row (a server the code connects to
  on one stays in the manifest beside `*:*`, a range or a `*.` host, and a pattern that writes the port or names the host and the port is what reaches
  it). 366 rows before, 367 after, none expected to fail.
- The sync records the ports a network pattern reaches only when it writes the port as one number, whatever its host (the twenty-eighth recorded
  source, `src/broker/policy/reserved-ports.ts`): mail, DNS, remote access and IRC, the ten ports `23`, `25`, `53`, `139`, `445`, `465`, `587`,
  `3389`, `6667` and `6697`. It is read into `reservedPorts` of each compat entry, and the sync stops when the list changes shape or when either
  statement the SDK relies on does: a port is reserved when it is in the set, and a pattern names it only when its port is that one number, never
  `*` and never a range that holds it. An Orivon synced before the field says nothing and reserves no port.

- The conformance suite holds the new sentences of the Web3sites page about a list in `orivon.json`: a list in the file adds to what is detected
  (and a host or a port the list already covers is not added twice), any other value of the file wins, and a list never removes what detection
  finds, which `detectPermissions` false does. Two new rows (the covered host and port; the list that removes nothing, and the file alone with
  detection off), two rewritten (the merged manifest, and the block `start` and `build` print: the file's entries at their lines of `orivon.json`
  and the detected one at the line of the code). 364 rows before, 366 after, none expected to fail. The pages the suite reads are synced from the docs
  checkout again.

- The conformance suite holds the new sentences of the Build pages about a sub-domain wildcard: the Web3sites page's line on the host of a network
  pattern (`*.example.com` reaches every name under the domain and not the domain, and a `*` anywhere else, or `*.` over a public suffix, an address
  or a name of one label, is refused: `start` and `build` print the problem at the line of `orivon.json`; the row that held the old sentence is
  rewritten), its `net.https.connect` row (the images, videos and fonts a page loads come from the hosts listed: the synced page policy builds
  `img-src`, `media-src` and `font-src` from them, and `check` warns of one whose server they leave out and of none a wildcard names), and Port an
  app's line on the hosts a server answers with: two new rows, one rewritten.
- `start`, `build` and `check` take a sub-domain wildcard, `*.example.com`, in `capabilities.net.https.connect`, `net.tcp.connect` and `net.udp.send`
  (any port the list takes), and refuse each other host that writes `*`, as a problem at the line of `orivon.json` (or of the site's manifest) that names
  the key, the pattern and what to write instead: a `*` anywhere but the whole first label, once (`a.*.example.com`, `*example.com`, `**.example.com`),
  and a `*.` over a public suffix by the whole list with its private section (`*.com`, `*.co.uk`, `*.github.io`, read with `tldts`), over an address
  (`*.93.184.216.34`), over a name of one label (`*.localhost`) or over text that is not a name (`*.-a.example.com`). `*.` followed by an empty label
  (`*..example.com`) is a `*` out of place. Before, they said nothing and the browser refused the whole manifest. The one reader of a pattern's host is
  `src/rules/host-pattern.ts`; `manifest.schema.json` takes any string there, as it did.
- The conformance suite holds the new sentences of the Build pages about `net.fetch`: the Supported functions page's bullet that `net.fetch` and a
  session's `fetch` need the host's permission, which orivon-sdk declares from the address written in your code, and the Web3sites page's permissions
  table, which names `net.fetch` and a session's `fetch` under `net.https.connect` and `net.fetch` of an `http:` address under `net.tcp.connect`: three
  rows, run against detection.
- Detection reads `net.fetch` and the `fetch` of a session as it reads `fetch`. A request of Electron's main to another origin goes out through
  the shim's own client, so its host needs the Web3site's network permission: an `https:` address the code writes (a literal, a constant, a template,
  a sum, what a function of the same file returns) is declared under `net.https.connect`, and an `http:` address under `net.tcp.connect`, with port 80
  where it names none. An address of the site's own, a `file:` or `data:` address, a scheme the app serves itself, and one made with `pathToFileURL`
  give no row. An address the code does not write is a warning at its line, which a page's `fetch` does not give, since main has no page of its own
  to ask: `host` for a name that does not fold, `built-address` for one made from parts or read in a package. A session is `session.defaultSession`,
  one `session.fromPartition(...)` or `session.fromPath(...)` answers, or the `session` of a window or a `webContents` (`new BrowserWindow`,
  `BrowserWindow.getFocusedWindow()`, `fromId`, `fromWebContents`, `BrowserView`, `WebContentsView`, `webContents.getFocusedWebContents()`,
  `webContents.fromId`), followed through the names and properties that hold it; one passed in as a parameter is not seen. The members of a session
  of the last two kinds are named under `session` in the support report, as the default session's are.
- `build` warns, once at the line of each `utilityProcess.fork` of the app's own main process, preload or processes, when `electron.processes` does
  not list the file it starts, and names the key to add (`starts "jobs/sync.js" as a process, which electron.processes does not list ...`); in Orivon
  such a start throws an error, and `build` passed in silence. The path is read as a read of a file's path is (`__dirname` as the bundle answers
  it, `app.getAppPath()`, a constant, a template, a `?:` on `process.env.NODE_ENV` taken as "production") and looked up as the shim looks a fork up:
  a file under the app's folder names the key equal to its path or one that differs only by its script extension, a file under main's folder names
  each key that is that file in any folder. A path outside the project, and one the code builds as it runs where `electron.processes` lists some
  process, are left unsaid; one built as it runs where it lists none is said with no file to name.
- A datagram socket that sends and that the code never binds is declared as the bind Node makes at its first send: port 0 on every interface,
  `net.udp.bind.network` with `49152-65535`, at the line of that send, beside the row of the send itself. A socket is the one object a call of
  `dgram.createSocket` made, followed through the names and the properties that hold it: another socket the code binds does not answer for it, and
  one bound anywhere in the file asks for no more than its bind says. A socket the code is given as an argument is not seen, as before.
- Detection reads a `fetch` whose address comes back from a function of the same file. Where every `return` of the function (an arrow's
  body included, through `await` and through a function that returns another's answer) writes an address, the page's `fetch` declares each
  `https:` host it names, and an address of the site's own stays no row; where one `return` does not fold, `start` and `build` warn at the line of
  the `fetch` that the host is not in the code, as for a `net.connect` whose host the person types in. A call of a function the file does not
  declare, or one it assigns again, is left unread and unwarned, as a `fetch` of a variable is.
- `orivon-sdk` exports `orivon`, typed `Orivon`: `import { orivon } from 'orivon-sdk'`. In Orivon it is the browser's own `window.orivon`, the
  same object, when the module is read after the browser put it in the page, and otherwise an object whose calls reach it when it is there. In any
  other place each function rejects, or throws where the browser's own answers at once (`orivon.fs.readFileSync`, `orivon.app.onOpenUrl`, and
  reading `version`), with one sentence that says the page is not running in Orivon and names `isOrivon()`. A bundler leaves it out of a page that
  imports only `isOrivon`. `@orivon/site` reads `globalThis.orivon` once as it is loaded; the pages that said it touches no global until a function
  is called say it needs no window.
- Two conformance rows hold the Next.js section of the Frontend frameworks page: `withOrivon` sets `images: { unoptimized: true }` in a static
  export whose config names no image loader, and in a Next.js project that existed before `init`, `build` and `start` stop before Next.js runs with
  one line for each setting the build needs that is still missing, naming the file and the line to add.
- A Next.js project is checked before Next.js runs (`nextSettingsMissing`, `packages/sdk/src/adapters/next-check.ts`): `next.config.*` and
  `package.json` are read, and each setting the SDK's Next.js build still lacks is one problem with the file, the line where it goes when the file
  shows one, and the line to add. The settings: `withOrivon(...)` around the export (`export default withOrivon(nextConfig)` with
  `import { withOrivon } from 'orivon-sdk/next'`, or `module.exports` and `require` in CommonJS), `output: 'export'` (in place of another `output`
  at that one's line), no `cacheComponents: true` or `partialPrefetching: true`, which a static export stops with, and `"orivon-sdk"` in
  `devDependencies` where the configuration imports `withOrivon` from it and the project neither names nor has it. A configuration the file does not
  show whole (an export read from another file of the project, an `output` computed or spread in) is not asked for. `withOrivon` sets
  `images.unoptimized` where the configuration writes a static export and its `images` name no `loader`, `loaderFile` or `unoptimized`, so a page
  that uses `next/image` exports with no image server; nothing asks for it. The adapter's own findings for a configuration that does not call
  `withOrivon` or writes no static export say the line to add in the same words.
- `init` at the root of a workspace (`workspaces` in `package.json`, as a list or as `{ "packages": [...] }`, or a `pnpm-workspace.yaml`)
  that is no project it knows names the package that is an Electron app as the folder to run `init` in, or lists every such package, and
  writes nothing: it said the folder had no framework and asked for `--output`. In a package that names no package manager and holds no lock
  file, the commands `init` writes run the one the workspace's root names or holds the lock file of, where they ran npm.
- `build` and `init` name each file an Electron app's main process, preload or process reads from the app's own folder that `electron.files`
  does not list, once, as a hint at the line that reads it with the entry to add (`add "dist/static/map.json" to electron.files`): in Orivon
  such a read finds no file and fails with an error that names none. A read is a `readFile`, `readFileSync` or `createReadStream` of `fs` (or
  `readFile` of `fs/promises`) in the project's own code whose path is made of `__dirname`, `app.getAppPath()`, `process.cwd()` or
  `process.resourcesPath` and literal parts, with `__dirname` as the bundle answers it and a `?:` on `process.env.NODE_ENV` read as
  "production"; only a path with one value that is a file of the project is named.
- `build` ships few files. Through Vite: one style sheet for a site of one page, a file under 16 KiB (not a script) put into what loads it, and
  the shim's modules a page loads after a dynamic import in one chunk (Rolldown's `output.codeSplitting`, Vite 8 and later); a setting the project's
  Vite configuration writes for one of the three is kept, and named in a line. `withOrivon` sets Turbopack's `experimental.turbopackChunking` on
  Next.js 16.5 and later where the configuration has none. A folder of pages ships a bundled script without the files it was made from. No `.gz` or
  `.br` copy of a file the site holds is shipped (an Electron app's files aside): they are counted in one warning.
  `docs/site-publishing.md` has the section.
- `orivon-sdk start` makes each page of a site whose code needs its permissions wait for them as its built page does. Where the manifest declares a
  capability or the source imports a Node module or `electron` (`waitsForGrant`, as `build` reads it) and `gate` is not `off`, the proxy places the
  visitor page's two tags, the second with `data-wait="grant"`, ahead of the first code of each page it sends, behind the link to the manifest: ahead
  of a dev server's client script, of an Electron app's boot and of every script of the site, so in Orivon none of them runs before the person has
  answered. The tags carry the gate's mode and neither `address` nor `mount`, and nothing is put in `<body>`. The proxy answers the five files of
  `orivon-gate/` once a page carries the tags. One script runs while a page is held, the one a page `start` serves reloads by, at
  `orivon-start/wait/reload.js`: its stream tells the page to load again when the manifest `start` serves, or whether the site waits, changed. Whether
  a site waits is read at every page from the project as it is now, and `start` says in one line when an edit makes the site wait or ends that.
- An Electron app served by its own dev server (`electron.start`) is given the files `electron.files` lists: `start` packs them as `build` does and
  names their index in the boot's config, and the proxy answers the index, the parts and a `sqlite3.wasm` beside a bundle from the state folder, byte
  for byte, with the type each name gives (`DiskFile`, `proxy-store.ts`: it keeps 256 names for the developer's pages and 16 for a page another site
  opened, and no bytes). An edit of a listed file packs them again and reloads the open pages.
- `orivon-sdk init --desktop` makes one project a Web3site in Orivon and a desktop app in Electron, for React, Vue and Svelte on Vite. In a folder
  with no project it writes the framework template and a desktop shell and installs once; in a Web3site it adds the shell alone and changes nothing
  a developer wrote (a file or a key of `package.json` that is there is kept and named); `--dry-run` names all of it and writes nothing. The shell is
  `main.cjs` (one window, Node given to the page), `vite.desktop.config`, `"main"` and the scripts `desktop` and `desktop:build` in `package.json`
  with `electron` and `@electron/remote` pinned, and the `electron` block in `orivon.json`, so in Orivon the same main file runs in the page. The
  Vite plugin takes `orivon({ desktop: true })`: an import of a Node built-in or of `electron` becomes a module that asks for the real one when the
  page runs, of Electron's `require` on the desktop and of the shim's runtime in Orivon, so one build of the page runs in both. Next.js is refused by
  name. `docs/site-desktop.md` is the page (tests in `init-desktop.test.ts`, `vite-desktop.test.ts` and `desktop-both.test.ts`, which builds the two
  examples of the Web3sites page once and runs them both ways with no Electron started). `npm run smoke` takes each Vite template through
  `init --desktop` as well, with the first example as its page: one build in `dist/` and in the site, and the example's port still declared.
- `window.orivon` is typed with the five members the synced Orivon adds: `getStandards()`, `resolve(domain)` (records of `ResolvedRecord`),
  `askCrypto()`, `askAddress(standards)` and `askAddresses(standards)` (addresses as `SharedAddress`). Detection gives `orivon.getStandards()`
  the `integrations.list` row and the page's `fetch()` of an `ipfs://` or `ipns://` address the `fetch` row, as the browser holds them; the
  four members that ask the person at the call need no manifest key and get no row (tests in `detect-page.test.ts`). The rows of the Orivon
  functions page those members keep now hold.
- In Orivon the visitor page holds a Web3site whose code needs its permissions until the person grants them: before the grant its tab has no Node
  `process`, and a module of Node the site imports throws. `build` marks the second tag `data-wait="grant"` where the manifest declares a capability or
  detection finds an import of a Node module or `electron`; while the tab has no `process`, the gate holds the page as it does for a visitor and says
  the site is waiting for its permissions (`decide` in `gate/core.js` answers `wait`), and the reload that follows the grant starts it. Nothing changes
  outside Orivon, or in Orivon for a site without the mark, and `gate` `off` places nothing, so nothing waits. Where the visitor page is placed, the
  link to the manifest now stands just ahead of its two tags, since a page the gate holds reads nothing after them. `docs/visitor-page.md` has the
  section.
- `orivon-sdk/webpack` and `orivon-sdk/esbuild` give `orivon()`, the one line a project those bundlers build adds to its config (`plugins: [orivon()]`):
  in a page every Node built-in and `electron` resolves to the shim's modules, one copy of each, a `require()` to the CommonJS form; a built-in the shim
  has none for stops the build with its name and the importing file; the shim's notice is kept. The esbuild plugin is the shim's own with a page's
  options. A build for Node keeps Node's modules and gets the stand-in for `electron`. The SDK runs neither bundler: such a project names its commands in
  `orivon.json`. `build` reads the page scripts a project's own command wrote: a built-in still imported is a problem, one loaded by a call
  or a bundler's stand-in a warning, each naming the plugin line to add.
- Detection reads the packages a site imports, from the project's own code into `node_modules`: each file as a browser build takes it (`exports`
  and `imports` with the browser's conditions, the `browser` field's entry and swaps, `module`, `main`; Node's for an Electron app's main process
  and preload), and a use in a package carries the package's name, file and line (`src/detect/packages.ts`, `crawl.ts`). A package's file is
  parsed only when it loads a built-in or names a page function a rule reads. In a package `fs` is asked for where it is used, not where it is
  loaded, an address it builds is one warning for the package and the permission, and a row names the project's own line where there is one.
  What each file gave is kept in `.orivon/cache/detect.json` by its bytes, so a run reads no file that has not changed, and a cache another
  build of the SDK wrote is not read (`src/detect/cache.ts`). A bare name of a built-in is the built-in unless the shim has no module for it and
  a package of that name is installed, one rule for the Vite plugin and detection (`src/adapters/builtin-or-package.ts`); the Vite plugin names
  the line that imports a built-in the shim has no module for. A tsconfig `paths` alias leads to a `.vue` or `.svelte` file, and SvelteKit's
  `$lib` to `src/lib` before SvelteKit has written its tsconfig.
- `orivon-sdk start` and `build` make a Next.js project through its own Next.js when `orivon.json` writes no `build` (`framework` `next`, else a folder
  with a `next` dependency or a `next.config.*`): `start` runs `next dev` on `127.0.0.1` at a free port behind the proxy, and `build` runs `next build`
  and takes the static export. `withOrivon` from `orivon-sdk/next`, one line around the configuration, sends a page's Node built-ins and `electron` to
  the shim under Turbopack and under webpack and leaves every other setting. A project with no Next.js installed, a configuration that does not call
  `withOrivon` or sets no `output: 'export'`, a built-in the shim has no module for, and a server-only feature a static export refuses each end with
  one finding. `init --framework next` writes the template `web3site-next`, or its JavaScript twin `web3site-next-js`; a template names the CID of its
  twin (`smoke.jsCid`) where the two builds are not the same bytes.
- Detection reads an Electron app from `electron.main`, `electron.preload` and each of `electron.processes`, as Node, beside the scripts of each
  page the app lists, as one walk over one cache: what main, the preload or a process asks for is in the Permissions block and the manifest's
  `capabilities`, and the support report joins the uses of every part. A file two parts reach is read once and its uses given once, unless a
  name in it means a package on the page and Node's module in main. A module that main, the preload or a process loads by a name the code
  computes is a warning with its line; a name that folds to a constant is read as that module. `init` in an Electron app reads the app's own
  files only, each once (the crawl's `packages: false`).
- The tests of the five pages of the build section, one `it` for each promise a page makes, and `npm run docs:rows`, which prints how many rows each page has, how many still expect to fail, and which.
- `orivon-sdk init` in a folder that holds no project writes a new Web3site in React on Vite, from the template `web3site-react` (TypeScript) or its
  JavaScript twin `web3site-react-js` (`--lang js`), which `npm run generate:templates` makes by taking the types out and `npm run check:templates`
  holds. It asks the framework and the language at a terminal (React and TypeScript by default, `--yes` takes both), writes no file over one that
  is there, merges the template's `package.json` into the folder's own (adding what it lacks and naming it, keeping every key it has) and installs
  with the folder's package manager. `--framework next` says its template is not in this version yet. In a project `init`
  with the folder's package manager. `--framework vue` and `svelte` say their template is not in this version yet. In a project `init`
  decides in order: an `orivon.json` there stops it, a framework it knows is named in `orivon.json` (`react`, `vue` or `svelte` for a Vite project
  that depends on one), pages at the project's root are taken as they are (`"framework": "html"`, nothing else written), a `build` script it does
  not know is asked about as before, and anything else is a new project.
- `orivon-sdk init` in an Electron app (a `package.json` that depends on `electron` and names a `main`), before any framework: it prints
  `Electron app found` with the main process and its `ipcMain` handlers, the preload and what it puts on `window`, the page, the commands
  that build and serve it and the output folder `dist-orivon/`, each read from the app itself (its webpack and Vite configs, `tsconfig.json`,
  the code of main and its scripts), and writes `orivon.json` with the `electron` block alone, editing no other file. A key it cannot find
  reads `none found`, with what to write by hand where the key is needed.
- `orivon-sdk init --framework vue` and `--framework svelte` write a new Web3site in Vue or Svelte on Vite, from the templates `web3site-vue` (the
  router with the hash history in `src/router.ts`, a component that opens in `onMounted` and closes in `onUnmounted`) and `web3site-svelte` (a
  component that opens in `onMount` and returns its cleanup), and their JavaScript twins `web3site-vue-js` and `web3site-svelte-js`. The
  generator takes the types out of each `<script lang="ts">` block of a `.vue` or `.svelte` file, and leaves `vue-tsc` and `svelte-check` out of a
  twin; a twin that packs to other bytes than its template has the CID `smoke.jsCid` names. The smoke takes the first example of the Web3sites
  page for each framework and language from the synced page, and type-checks it with the framework's own checker.
- `orivon-sdk`, a sixth package and the one a developer installs: `npx orivon-sdk` runs the command line of `@orivon/sdk`, `import { isOrivon } from 'orivon-sdk'`
  re-exports `@orivon/site`, and `orivon-sdk/globals` and `orivon-sdk/types/electron` type `window.orivon` and the `electron` module of a project that does not install
  it. `orivon-sdk/node/<module>` and `orivon-sdk/electron` re-export the shim's modules from a path every bundler resolves, generated by
  `npm run generate:orivon-sdk` and held by `npm run check:orivon-sdk`; `orivon-sdk/vite`, `/next`, `/webpack` and `/esbuild` re-export the modules of `@orivon/sdk` for those bundlers,
  which gains the matching `exports`. `isOrivon()` is new in `@orivon/site`: `true` when the page has `window.orivon`. The repository's root workspace is named
  `orivon-sdk-workspace`, and `verify:packed` names each tarball after its folder because `@orivon/sdk` and `orivon-sdk` would be one file name.
- `orivon-sdk start` and `build` make a project through its framework when `orivon.json` writes no `build`: a Vite project (`framework` `react`, `vue`,
  `svelte` or `vite`, else a folder with a `vite` dependency or a `vite.config.*`) through its own Vite, a folder of pages (`html`) by the SDK, and any
  other framework by the commands of its row (`src/adapters/`, `adapterFor`; `makingOf` in `src/project.ts` is the one place that decides). Both print
  the Permissions block of what the source needs before anything else, and the manifest they serve and write declares it: detection is read for
  real, where it was read as nothing. `start` in such a project ends its lines with `Web3site ready: open http://127.0.0.1:4780 in Orivon`, serves the
  manifest from memory, and reads the project again after each edit, printing the block again only when it changed. The Vite adapter adds one plugin,
  `orivon`, which is also what `import { orivon } from 'orivon-sdk/vite'` gives a Vite a developer runs: Node built-ins and `electron` resolve to the
  shim's compiled modules (kept out of the dependency optimizer, so a pre-bundled package and the page share one copy), a worker gets a plugin of its
  own, SSR keeps Node's modules, a built-in the shim has no module for stops the build by name, and the shim's licence notice is put back into
  minified files. A project a command builds, and one no framework is found for, build as before. `docs/site-dev.md` has the section.
- Detection reads the frameworks of the Web3sites page where each starts: a `.vue` or `.svelte` component a module imports is read as its own
  script blocks in place (`<script setup>`, a module script, `lang="ts"`), so each use keeps the line and column of the file written, and a
  `<webview>` of its template is a use too (`src/detect/sfc.ts`); a SvelteKit project from its routes and hooks that run in the page, never a
  `+server` or `.server` file; a Next project from each module that opens with `'use client'` and what it imports, never a server component's
  own imports (`src/detect/page-modules.ts`).
- `orivon-sdk build` and `start` make an Electron app: a project whose `orivon.json` has an `electron` block is made by an adapter of its own
  (`src/electron/`, the maker `electron` of `makingOf`). `electron.build` runs first. The folder of the first `electron.page` is the site, read and
  never written, and that page is the manifest's `entry`. The main process, the preload and each file of `electron.processes` are bundled from
  source over one shared runtime into `orivon-electron/`, each under the hash of its bytes, as a classic script or, where the code needs one, an ES
  module; an app that lists a process also gets the shim's script a process starts from, named in the configuration as `processRuntime`. The shim's boot script is written there with the call that hands it its configuration (`src/electron/boot-config.ts`, which a test holds
  equal to the shim's declaration), and each listed page has its scripts held (`type="orivon/held"`) behind the boot script until the main process
  has run, with a link that fetches each file meanwhile. The out folder is `dist-orivon/`. `start` makes the same in `.orivon/start` with `dev`
  set, serves it behind the proxy and makes it again when a file of the project changes; a problem after an edit leaves the pages as they were.
  A site with no `electron` block whose own source imports `electron` gets the shim's identity script from `build`, as the first script of each
  page that runs one, unless `identifyAsElectron` is `false`, and `start` places it in each page as the proxy sends it. A test opens the site
  built from a toy app in the page the shim tests its own boot in, and holds the order the app records to the order it records in Electron.
  `docs/site-electron.md` is the page.
- Detection reads the expressions of a `.vue` or `.svelte` template in place, so a call written only in a template is a use at its line and
  column, as one in JSX is: Vue's `{{ }}` and the values of its directives (`v-on`/`@`, `v-bind`/`:`, `v-if`, `v-show`, `v-model`, the list of
  `v-for`, ...), Svelte's `{...}`, the expressions of its blocks and its directives' values. A name means there what the component's script
  makes it mean; a Vue template reads what `<script setup>` declares or what `setup()` returns, and never a page global. An expression that
  does not parse is left out, and the rest of the file is read (`src/detect/sfc-code.ts`).
- An Electron app's `electron.files` are shipped with its Web3site (`src/electron/files-pack.ts`): each listed file, and each file of a listed
  folder, is packed into `orivon-electron/` in the shim's format, the files in the order of their paths, their bytes in parts of at most 32 MiB
  and an index, each named by the hash of its bytes, and the configuration names the index and its stamp. At the app's first start, and after a
  build that changes a file, the boot writes each file under the app's folder at its path from the folder of `orivon.json`, where the app's own
  code looks for it. `build` says how many files, bytes and parts it packed, and warns past 800 files, which the first start writes at about 80 a
  second. A listed path that leaves the project, is not there, is in a folder the SDK writes, or holds a link is a problem; a later build leaves
  no index or part of an earlier one. A process is bundled for the Worker the shim runs it in: a classic one leaves its exports where the Worker
  reads them, an `import()` of a path the build cannot read becomes a call of the Worker's `require`, and when one process needs an ES module every
  process is one. A process that holds the SQLite engine in an app whose `orivon.json` does not set `crossOriginIsolated` is a warning: a build
  never sets it.
- `orivon-sdk start` runs an Electron app's own dev server for its page (`electron.start`, a server of the page alone such as Vite's), as a
  site's dev server is run, reads the loopback address it prints, and puts the proxy in front of it; `electron.build` does not run. The main
  process, the preload and each process are bundled as `build` bundles them, the boot is made with the same configuration (`dev` set), and each
  listed page the dev server answers is held behind it as the proxy sends it, the boot and the bundles answered from memory
  (`src/electron/dev.ts`). An edit of a file they are made from bundles them again and reloads the open pages; any other edit is the dev
  server's, whose own hot reload goes on. Whether a page calls `require` is read on the dev server. Ctrl+C ends the dev server's whole group.
  The proxy changes a page in one place, its page hook (`PageHook`, `src/dev/proxy.ts`), whose files it keeps under the bound it keeps for a
  fitted page's, and it answers the reload stream for a hook whose pages change by themselves. A top-level `start` beside an `electron` block
  is a problem that names `electron.start`.
- The main process and the preload of an Electron app are bundled with what the app's own build puts into them. For an app whose `package.json`
  names another file than `electron.main` as `main`, `build` and `start` read the bundler config that builds them, in a process of its own in the
  project's folder with a time limit (`src/electron/harvest.ts`, `harvest-child.ts`): webpack's `DefinePlugin`, `EnvironmentPlugin` and
  `resolve.alias`, Vite's `define`, `resolve.alias` and `import.meta.env`, electron-vite's two sections, and the names Electron Forge defines for
  each window. Each value kept is a hint at the config, each one the bundler takes no setting for is a warning, and so is a config that throws,
  ends its process or does not answer; `process.platform`, `process.arch`, `process.type` and `NODE_ENV` stay the SDK's. A name nothing declares
  is bundled as a member of `globalThis`, with a warning at the first line that reads it (`free-names.ts`); `bindings` and `node-gyp-build` are
  bundled as a loader that throws when it is asked (`stand-ins.ts`); and a `.br` or `.gz` file of the page folder with no plain file beside it,
  in an app whose main process inflates in a scheme handler, is written inflated under its own name in the site (`inflate.ts`). `electron.main`
  may name the file the app's own build wrote: it is bundled the same way and no config is read.
- One project file, `orivon.json` at the project's root: the SDK's settings (`framework`, `detectPermissions`, `identifyAsElectron`,
  `electron`, `build`, `start`, `port`, `out`, `gate`, `site`, `listing`, `orivon`) beside the manifest's own keys, each optional, and the
  file too. `build` composes the site's manifest from those keys, with `id`, `name` and `version` from `package.json` where the file writes
  none (`src/project.ts`, `src/manifest/compose.ts`), and writes the site to `dist/` (`dist-orivon/` with an `electron` block); the build
  record, the staging folder, a framework output that is `dist` itself and what `pack` and `listing` write go to `.orivon/`. A key in
  neither set is a problem that names the key it resembles. `init` writes `orivon.json` and adds `.orivon/` to the `.gitignore` it edits.
- The SDK's own bundler, `ownBundler` of `src/bundle/own-bundler.ts`: esbuild with the shim's plugin, which resolves Node's modules and
  `electron`. It runs the project's own `esbuild` when one resolves from the project folder, is at least the version the shim's plugin asks
  for and answers a call, and `esbuild-wasm` otherwise. Each entry is written as one script named by its hash, as a function that runs at
  once or as an ES module, with the shim's modules inside the bundle or, for the processes of an Electron app, as stubs over one shared
  runtime (the shim's plugin writes them; a shim whose plugin takes no options is said, and nothing is written). A Node module the shim has
  none for is a problem with the file and the line that imports it; a file outside the project is named in the bundle by its place under
  `node_modules`, so the same source gives the same bytes wherever it is built; an `await` outside every function is found by esbuild's own
  parser, and only an ES module is written for it; a bundle that holds the SQLite engine gets `sqlite3.wasm` beside it.
- The static adapter (`src/adapters/static.ts`), for a project that is a folder of pages. Its build copies the folder (`site` of
  `orivon.json`, else the first of the project folder, `site`, `public`, `www` and `docs` that has an `index.html`) into `.orivon/raw/`,
  and bundles each script of a page that loads a Node module, `electron` or calls `require()` with the SDK's own bundler: a script as a
  function that runs at once, a `<script type="module">` as an ES module, written beside the script (or beside the page, for one written in
  it) with the tag pointed at the bundle. A script that asks first whether `require` is there is left as written. Its start does the same
  into `.orivon/start/`, serves that folder on a loopback port by the rules an installed site is answered by, watches the pages folder,
  makes again what changed, and reloads the open pages through a stream of server-sent events and a script of the server's own, placed in
  each page as it is answered and never written to disk.
- `orivon-sdk start` is the command `dev` is, under the name the pages use; `dev` stays as its older name. `@orivon/sdk` has three more
  runtime dependencies, each with its reason in `packages/sdk/README.md`: `typescript`, which reads a project's source, `esbuild-wasm`, its own
  bundler for a project with no `esbuild`, and `@orivon/shim`, the Node and Electron modules a site imports. None has an install script or a
  native binary, and the shim's `esbuild` peer is optional and not installed. `src/detect.ts`, which says which framework a folder is, is
  `src/framework-detect.ts`.
- The Claude Code skill `skills/orivon-web3site/` (`SKILL.md`, `first-run.md`, `traps.md`, `publishing.md` and a README that says to copy the folder into
  `.claude/skills/`), for the coding agent of a developer who takes a framework project to Orivon as a Web3site: the model in one screen, the commands in
  order, the first run with the lines each command prints, and the traps a real project met, each with what to do. `@orivon/sdk` ships it beside
  `skills/orivon-integration/`, and `verify:packed` fails when the packed package lacks either `SKILL.md`. `docs/visitor-page.md` says what a visitor
  outside Orivon sees state by state, the three modes, `address` and `mount`, what `build` writes, the policy a page has to allow, what is promised
  and what is not; each is held by a test of the gate's own words. The command pages list `dev --no-run`, the Visitor page row of `doctor` and the
  files of `src/dev/` and `src/preview/`; what `init` writes, `init` in a project and the fields of the recipe `dev --recipe` prints are in
  `docs/templates.md` and `docs/getting-started.md`.
- `orivon-sdk dev` runs a framework project's own dev server behind the proxy of `src/dev/`. In a project with a `build` and a `dev` section it
  checks the manifest source, listens on `dev.port` (4780 when left out) and takes no other port, starts `dev.command` as `build` starts its
  command (in a process group of its own, its output passed through, its input closed), waits until `dev.url` accepts a connection (`localhost`
  on both loopback families, a notice after ten seconds, no deadline) and prints the address to open in Orivon. `--no-run` expects a dev server
  you started yourself. Ctrl+C or a termination request closes the proxy and ends the dev server and everything it started (asked to end, then
  ended after five seconds) and exits 0; a dev server that ends by itself ends the command with its code. A project with a `build` and no `dev`
  section is a problem that names the two keys to add. `preview` answers only a request addressed to `127.0.0.1`, `localhost` or `[::1]`, by the
  guard the proxy uses, since its folder is a site not yet published. `build` and `dev` share the `PATH` their commands run with (`command-env.ts`),
  and `preview` and `dev` the signals that end them (`interrupt.ts`, which now also ends on SIGHUP). The section "The visitor page" of
  `docs/cli-site.md` is the page `docs/visitor-page.md`.
- A site with no build step carries the visitor page too. The `site` template copies the five files of `@orivon/site`'s `gate/` folder into
  `site/orivon-gate/` and its `index.html` holds the two tags and the `<noscript>` text exactly as `build` writes them for a page at the
  root; `init` in a plain HTML project copies the five files into the site folder it found and prints the tags to add, editing no page.
  `doctor` holds the five files to the installed package's, naming the ones that differ or are missing; `check` of a project with no
  `build` and no integration hints once on each page that has none (the first three, then a count), says nothing when `gate` is `off`,
  and warns of a file of the five that a page carrying them lacks. The template's frozen CID changes.
- `orivon-sdk preview` serves the site folder on `127.0.0.1` (port 4781, or `--port`) and answers each path as Orivon answers an installed site:
  the decision is the browser's own `src/loader/serve/path.ts`, taken by the sync at the commit the SDK is already synced at with the files it
  imports and `content-type.ts`, over the files `hash` walks, so the root, a file, a route a page load names and a refusal are what Orivon
  answers; no path reaches a file outside the folder. It prints a line for each request (`--quiet` leaves them out), refuses a stale build and a
  port in use before it listens, and ends on Ctrl+C with exit code 0. The sync gains the transform `policySibling` for the import of a policy file.
- `orivon-sdk check` says when a page loads a script or a style sheet from a file the site folder does not hold (a `<script src>`, a
  style sheet link, a `modulepreload` link, an `@import` in a `<style>`), as a warning with the line, the address as written and the path it
  resolves to. The address is read as a browser reads it: from the folder of the page or of its `<base href>`, from the root of the site when
  it begins with `/`, with the query and the fragment dropped and percent-escapes decoded; one that climbs above the root is said to lead
  outside the site. A page in a folder whose relative addresses were written for the root loads nothing and shows nothing wrong, which this
  names. Links, forms, images, fonts and media are left alone. A page shows at most three files and one line for the rest, and at most three
  pages are shown with one line for the others, so one wrong prefix over two hundred pages is four lines. `check`'s exit code does not change.
- `orivon-sdk check` says what on the pages of a site will not run in Orivon, before the site is opened there: each inline script, `on...=`
  attribute, inline import map and script from another host, with its page and line, at most three of a kind on a page and one line for the
  rest, what `fitPage` cannot fit as warnings, and, for a project with no build, a hint on each page with no link to the manifest.
  A folder a build wrote says to run the build again only for a page the build could still fit, and the script of another host is a problem
  here and no longer also a warning of the reach rule. The sync records the script sources a registered site's pages are served with (the
  twenty-sixth recorded source, `src/loader/serve/csp.ts`, read into `pagePolicy` of each compat entry, and the sync stops when the list or the
  statement that writes it into the header changes); an Orivon synced before it checks no page and says so once.
- `@orivon/sdk` fits an HTML page to the policy a registered site is served under (`src/bundle/page.ts`, `tree.ts`): each inline script that
  runs becomes a file beside the page, each `on...=` attribute the event handler of its element, the page gets the link that points a browser at the manifest, and what
  cannot move (an inline import map, a `javascript:` address, a `<base>` outside the site) is a warning. It adds `parse5` as a seventh
  dependency; `orivon-sdk build` calls it.
- `orivon-sdk build` places the visitor page on every page of the site it builds, unless `gate` is `off`: the five files of `@orivon/site`'s
  `gate/` folder go to `<out>/orivon-gate/`, two script tags go ahead of the first script or stylesheet of each page, and the text for a
  visitor with no JavaScript goes first in `<body>`, so a browser that is not Orivon is told what the site needs. `gate` in `orivon.json`
  may now be an object of `mode`, `address` and `mount`, the last two held to what the visitor page itself accepts; `check` hints when a project
  with a build names no address, and says nothing of the visitor page's own files. `build.json` records what the page was placed from, so
  `check`, `hash` and `pack` refuse a tree whose gate mode, address, mount or package files changed since. `@orivon/site` exports its five gate
  files, and `fitPage` takes text made from the folder a page resolves against.
- `orivon-sdk build`: runs the project's `build.command` (its output shown as it comes), copies `build.output` to `<out>/site`, fits the pages,
  writes the manifest from its source (the project's `orivon.json`, minus `$schema`; one that lists `assets` is refused), declares the bundle as
  `hash` does and writes `<out>/build.json`, the digests of the manifest source and of the output. `--no-run` builds from an output already
  there. `check`, `hash` and `pack` of a project with a `build` now refuse a site folder with no `build.json`, or one whose manifest source or
  output changed since, and say to run `build`. The commands of a site are documented in `docs/cli-site.md`, which joins the other thirteen pages;
  `SECURITY.md` says that `build` runs the project's own command with the developer's rights. A project file whose `out` lies inside
  `build.output` is now a problem, since the copy would be copied into itself.
- The `site` template (`orivon-sdk init <dir> --template site`): a Web3site with no build step and no integration, as a project to edit.
  One page, one stylesheet and one module script with no inline script or style, which ask for private storage and save a note in it,
  the runtime of `@orivon/site` copied in as `site/vendor/orivon-site.js`, and a test against the fake `window.orivon`. `doctor` holds
  that copy to the package's own file, and `dev` in a project that declares no integration and has no `build` says how to serve the
  folder from this computer and open it in Orivon. `npm run smoke` takes the template through `init`, `check`, `test`, `hash` and `pack`
  and fails when its own test ran no case.
- `@orivon/site`, a fifth package under the MIT licence: what a Web3site's page imports to work with `window.orivon` (the state the
  browser sees the page in, the grants as a store, links opened, errors in words, a retry on a limit) as one JavaScript file with no
  imports, and a fake `window.orivon` for unit tests at `@orivon/site/testing`. `check:version`, `stage:packages`, `verify:packed`,
  the typecheck and the release workflow now cover five packages.
- The repository skeleton: an npm workspace of four packages (`@orivon/contracts`,
  `@orivon/standards`, `@orivon/integration`, `@orivon/sdk`) with one shared version, strict
  TypeScript run directly by Node 22.18 or newer, and a test runner.
- Licences: the Business Source License 1.1 for the repository, and the MIT licence for the three
  libraries and the templates a developer takes into a project.
- Five guards, each with a test that shows it failing: `check:size`, `check:comments`,
  `check:no-secrets`, `check:public-words` and `check:version`; `npm run check` runs them in turn.
- CI that runs the typecheck, the tests and each guard as a step of its own.
- The sync tool, `npm run sync -- <orivon checkout> --commit <sha>`: it copies the files listed in
  `scripts/sync/manifest.ts` from one Orivon commit with `git archive`, rewrites their module
  specifiers to the `.ts` spelling, refuses a copy that imports anything outside its package, and
  records the commit and the hash of every file in `SOURCE.json`.
- `@orivon/contracts`: the capability API and integration types, the snapshot of their surface and
  the WIT file, synced from Orivon, with hand-written `globals.d.ts` for `window.orivon` and
  `window.orivonIntegration` and a consumer test that the package root brings them.
- Three guards, each with a test that shows it failing: `check:synced` (every copy hashes to
  `SOURCE.json`, nothing unrecorded sits among them, and with `--against <orivon checkout>` the
  copies are rebuilt from the recorded commit and compared byte for byte), `check:pure` (a copy
  imports only siblings in its package, or `@orivon/contracts`) and `check:ambient` (the globals
  match what the contracts say). `check:version` also compares the compatibility line of the READMEs
  with `SOURCE.json`.
- `@orivon/standards`: the official Standard modules (33 JSON files and their registry), the pure
  conformance runner, the module validator and the grammar of codes, synced from Orivon with two new
  specifier transforms (`contractsPackage`, `standardCodeSibling`), and a hand-written `index.ts`.
- Two generated files in `packages/standards/generated/`, written by the sync after copying: `codes.ts`
  (one TypeScript type per official code, and `CODE_META`) and `compat.json` (for each synced Orivon
  commit, which integration types, hostings and codes it runs, its limits and the shape of each
  integration type), with the two Orivon sources the table is read from recorded under
  `scripts/sync/compat-inputs/`. `check:synced` rebuilds both and fails on a hand edit.
- `@orivon/integration`: the page runtime `src/index.js` (`defineIntegration`, `refuse`, `log`, `progress`,
  `useCode`, `withDeadline`, `provideTunnel`, `agent`; one plain file, no imports) with hand-written
  `index.d.ts` typed per official code from `@orivon/standards`, and the Node test host `./test-host`
  (`createTestHost`, `loadEntry`, `runCodeVectors`, `createFakeUse`), which enforces the browser's rules for
  `provide`, holds every handle call to the standard's argument shapes and runs the official vectors as the
  browser does at install. A fixture site written with the helper is the package's own test.
- `@orivon/sdk`, the command line's core: `orivon-sdk check` reads a site's manifest the way the browser's
  loader does (root, every integration, the rules of each type, and compatibility with the Orivon it
  targets, `--target`) and says what is wrong in the loader's words, with `--score-hints` for what caps a
  Web3 Score level; `orivon-sdk doctor` reports Node, git, Kubo, Orivon, the synced commit and the project
  folder. Exit codes 0, 1 (problems) and 2 (usage); every sentence is in `words.ts`; from source the
  command re-runs itself with `--experimental-transform-types`. The project file is `orivon.json`.
- `orivon-sdk hash` and `orivon-sdk pack`. `hash` writes the manifest's `assets[]` (in place, leaving every other
  byte of the manifest) and `.well-known/orivon-ddoc.json` from the files of the site folder and prints the bundle hash
  with the browser's own code, synced into `packages/sdk/src/synced/`; `hash --check` writes nothing and fails when
  either file is stale. `pack` writes the folder as a CAR file with a CID equal to the one Kubo computes (`--kubo`
  cross-checks it), prints the CID and `pkg-hash`, and writes `out/pack.json`. Five dependencies for `pack`, each
  pure JavaScript under a permissive licence and listed with its reason in `packages/sdk/README.md`.
- `gen-compat` writes three more fields to each entry of `compat.json`: `manifestShape` (the manifest root's
  properties and which are required), `reservedTopLevelDomains` and the reserved link schemes
  (`reservedSchemes`, `reservedSchemePrefixes`), read with the TypeScript parser from the manifest contract
  and `src/protocols/reserved-names.ts` (now a recorded input of the sync).
- `orivon-sdk test` and `orivon-sdk dev`. `test` runs the official vectors of every code each page-hosted
  integration declares through the test host, prints the browser's own failure line, skips the vectors the browser
  skips at install (`--live` runs the network ones), and takes `--code` and `--entry`; a `component` entry says to load
  it in Orivon and a `data` entry has nothing to run. `dev` keeps the bundle hash fresh while the site folder
  changes and prints the steps that load the folder in Orivon's Unpacked view and the hash the card must show; with no
  Unpacked integrations in the targeted Orivon, or with `--recipe`, it prints the from-source recipe instead. The commands' detail moved to
  `packages/sdk/commands.md`.
- `gen-compat` writes two more fields to each entry of `compat.json`: `limits.manifestBytes`, read from Orivon's
  manifest parser (now its fourth recorded input), and `developerMode`, whether `src/main/unpacked/` exists at the
  synced commit. `hash` reports a manifest larger than the limit as a problem. `TestHost` also reports the codes its
  entry provides (`provides`).
- `orivon-sdk init` and `orivon-sdk listing`, and the first template. `init <dir> --template <name>` writes a project from
  `templates/<name>/` (the questions, the files that hold placeholders and the vendored runtime are in its
  `template.json`), takes each answer from a flag, the person at a terminal or the default, refuses a package name or a
  namespace the targeted Orivon refuses, and ends with `hash`. `listing` writes `out/listing.draft.json`, the fields of the
  Store's publish page, and asks the Store's own reader, copied from the Store site into `packages/sdk/src/synced-store/`,
  whether it would show them; a file name the Store's page would refuse is a warning. `templates/name-resolution` is a
  working resolver for one top-level domain, with its own test, README and licence.
- `npm run smoke` runs every template through `init`, `check`, `test`, `hash --check`, `pack` and `listing` and the
  project's own tests, and compares the packed CID with the `smoke.cid` the template freezes; CI runs it in the guards job.
- Seven more templates, each taken through the smoke with its packed CID frozen: `protocol` (`PROTOCOL_0_1` for one scheme, from a
  table of pages), `tunnel` (`provideTunnel` relaying over `host.net.connect`), `network-node` (the read group of `ETH_NET_0_1`,
  answering from a fixed table), `web3-score` (a provider folder with two sample verdicts), `catalogue` (a feed of two entries),
  `search` (an address with `%s`, and an optional suggest address) and `component-rust` (a `NAMES_0_3` resolver as a Rust
  component, with the build script, the jco step and the WIT). A template may freeze `smoke.expectCheck`, which makes the smoke
  expect exactly one problem from `check`, naming that text: the component template uses it for the module the smoke does not build.

- The developer documentation, eleven pages under `docs/`: getting started, the manifest, types and codes, hosting,
  testing, debugging, publishing, getting judged, versioning, the command line and the templates. Each opens with who it is for, and
  `scripts/docs.test.ts` holds the tables of `cli.md` and `types-and-codes.md` and the numbers of `debugging.md` to the code
  they describe.
- The Claude Code skill `skills/orivon-integration/` (`SKILL.md`, `new-integration.md`, `testing.md`, `publishing.md`,
  `traps.md` and a README that says to copy the folder into `.claude/skills/`), and `.claude/skills/orivon-sdk/SKILL.md`
  for agents working in this repository.
- `check:docs-links`: every relative link of a page must name a file, and every link into Orivon's repository must name a
  path a synced file comes from or one that `scripts/doc-link-allowlist.json` lists with its reason; `--against <orivon
  checkout>` also asks that checkout whether each path exists at the synced commit. `check:size` now reads every page of
  `docs/`, `skills/`, `templates/` and `packages/*/` and every README, at most 12 KB each.
- `npm run build:packages`, `stage:packages` and `verify:packed`: the four packages compiled to `dist/` with declarations
  whose specifiers say `.js` (a consumer's compiler refuses the `.ts` ones, TS5097), each laid out in `out/release/` with a
  `package.json` that names `dist/`, `templates/` copied into `@orivon/sdk`, and then used from their tarballs alone: a strict
  NodeNext project compiles an import of each library, and the packed `orivon-sdk` writes, checks, tests and packs a project.
- `.github/workflows/release.yml`, started by hand with a tag and a `publish` switch (off by default): the checks of CI,
  `check:published`, `check:public-words --strict`, the synced commit in the public Orivon main, the build and
  `verify:packed`, and with `publish` `npm publish --provenance --access public` (the secret `NPM_TOKEN`).
  `.github/workflows/sync.yml`, also by hand, syncs from given Orivon and Store commits and opens a pull request labelled `sync`.
- A `NOTICE`, one text, in `@orivon/contracts`, `@orivon/standards` and `@orivon/integration`: it says which of their files
  are copied from Orivon, at the commit `SOURCE.json` records, and that Orivon's maintainers license those files under the
  MIT License for use in these packages. `check:licence-files` fails for an MIT package whose pack does not list it and for
  notices that differ, the release runs it before it publishes, and `verify:packed` looks for it in each tarball.
- `@orivon/sdk` ships `skills/`, so the Claude Code skill is in the installed package; its README gives the path
  (`$(npm root -g)/@orivon/sdk/skills/orivon-integration`) beside the copy from a clone, and `verify:packed` fails when the
  tarball lacks `SKILL.md`.
- `scripts/sync/orivon-links.ts`: the step of the sync that writes the synced commit into every link to Orivon's repository
  on the pages, beside the compatibility line.
- `check` refuses a key inside `capabilities` that the targeted Orivon's manifest reader does not accept, at every level
  (`capabilities.net.https.connectt`, `capabilities.devices.hid[1].serial`), one finding for each key, where it only asked
  that `capabilities` be an object. The keys come from `capabilitiesShape` in each new entry of `compat.json`, read at sync
  time from the four files of the browser's manifest folder that list them (recorded under `scripts/sync/compat-inputs/`);
  the sync stops when a list moved, when the generator does not place a list, or when a contract names an object member
  with no list recorded for it. An entry synced before the field existed checks nothing and `check` says so with a hint.
- `@orivon/contracts` ships `manifest.schema.json`, a JSON Schema for the manifest written by the sync from `interface Manifest`
  and the same key lists: closed inside `capabilities`, open at the root, as the browser is. `check:synced` rebuilds it and
  fails on a difference.
- Orivon at e45fe72ce, in `@orivon/contracts` and the compatibility table: `orivon.fetch` reads any address the way a tab loads it,
  `orivon.integrations` lists what is installed (`installed`) and asks the person to add a package (`install`), and
  `orivon.app.clientId` gives this computer's id for the site. A manifest declares them with three new keys of `capabilities`:
  `"fetch": {}`, `"integrations": { "list": true }` and `"install": { "id": true }`. `check` and `manifest.schema.json` accept them for
  that Orivon and refuse them for the entries before it. `IPFS_0_3` and `SWARM_0_3` join the official codes. The sync reads the key
  lists of `secrets`, `trust` and `fetch` from `presence-capabilities.ts`, and those of `integrations` and `install` from
  `browser-reads.ts`, two more files of the browser's manifest folder.
- The fake `window.orivon` of `@orivon/site/testing` answers `fetch`, `integrations.installed` and `app.clientId` as the browser does
  without the grant, `denied`, until the site holds `fetch`, `integrations.list` or `install.id`, and `unavailable` once it does, since
  the fake reads nothing; `integrations.install` resolves `refused`, as a browser that shows no sheet does.
- `check` says what on a built site works in some places only (`src/rules/reach.ts`), as a warning or a hint and never a problem, for a project
  with an integration and one without: an address that begins with `/` (once for each page and style sheet, or once for a root `<base>`), pages
  in folders, files only another host reads (`_redirects`, `netlify.toml`, `CNAME` and the others) and `.gz` or `.br` copies of files, source
  maps that are more than a quarter of the bundle, a server a page loads from that `capabilities.net.https.connect` does not declare, a script,
  style sheet or frame from another server (refused whatever the manifest declares), and servers that scripts name when the manifest
  declares no `net`. A folder that has none of it prints what it printed.
- Two pages for a site made by a framework: `docs/site-getting-started.md`, from `init` to the site open in Orivon, with the lines each
  command prints, and `docs/site-frameworks.md`, a table of the rows `init` reads and what was built and opened in Orivon with each. The
  `init` lines for Next.js and SvelteKit now say each setting in a clause, the one that makes the framework write a static site apart from
  the one for relative addresses, and name the section of the second page that holds the configuration, where they carried it; the other
  rows are as they were.
- `docs/site-repeatable-builds.md` says which frameworks print another `Bundle` line at each build of the same source, measured by building each twice: Vite
  (React and Vue), Angular, Astro and a project with no framework repeat as they come; SvelteKit, Next.js and Nuxt do not. For each of the three it gives what
  moves and the setting that stops it (`version: { name }`, `generateBuildId`, and for Nuxt `buildId` and `experimental: { appManifest: false }`, with no setting
  found for `prerenderedAt` and a hook of the developer's own given as a workaround, provisional), and what was not measured. A row of the table has one more
  optional clause, `repeatable`, which `init` prints as a line that starts `Repeatable builds` and names the page, for those three rows; every other row prints
  what it printed. `docs/site-frameworks.md` no longer calls the SvelteKit setting provisional, `docs/cli-site.md` says the same file holds for what `build`
  writes and not for a framework's own output, `docs/site-publishing.md` says a rebuild is the same folder only where the framework's build repeats, and the
  traps page of the `orivon-web3site` skill has a row for each of the three.
- The file `build` writes for a page's `on...=` attributes runs a `load` handler on a style sheet link or an image once for each load of the element. An
  element loaded while its `load` event was still waiting to be dispatched ran the handler twice, once at once and once when the event arrived (a counter, a
  class toggle or a one-shot start in the handler went wrong; seen on an installed site after the browser's back, never through `preview`). The next entry says
  how an event that fired before the page was read is heard.
- A handler for a `load`, an `error` or another event that a resource or a media element fires by itself hears the event it fired before the page was read. The
  file `build` and `dev` write for a page's `on...=` attributes was loaded at the end of the body, so a `<link rel="preload" as="style" onload="this.rel='stylesheet'">`
  (the page stayed unstyled), an `<img onerror="this.src='fallback.png'">`, a `<script src onload>` and an `<iframe onload>` whose event came first were never
  heard, and in an installed site, where files answer at once, that is the usual order. A page with such a handler has the early file
  (`<page>.early.<hash>.js`, the one file of the page's `on...=` attributes), by a script tag in the head (the Changed entry on the early file's observer says where it stands),
  and nothing is written into the body. The early file listens on the document in the capture phase, where an event that does not bubble passes before the
  element's own listeners, and when the first event of a handler's type reaches the element that carries its marker it sets the handler on that element as its
  event handler, which the browser runs for that very event, with the element as `this` and as the event's target. It does so once for each element and handler,
  so a handler that sets `this.onload = null` is never set again, and it leaves a function that a script of the page assigned before the event alone. A handler
  whose event does not come before the page has been read is set as its element is read (the Changed entry on the early file, below, says how) and at the latest when the page has been read; the file keeps its listeners for as long as the page lives, as the entry after this one says (one for each event type on the document and two on the window, `readystatechange` and `DOMContentLoaded`; `document.open()` erases them until a file is handed over), and leaves no name on the window. It
  was first made for `load`, `error`, `abort`, `loadstart`, `suspend`, `emptied`, `stalled`, `loadedmetadata`, `loadeddata`, `canplay`, `canplaythrough`, `durationchange`,
  `play`, `playing`, `waiting` and `ended`, the events an element fires by itself while the page is read; the entry after this one gives it every event of an element. The call made at once from a style sheet's or an
  image's state is gone, so a link that preloads a style sheet is switched by its load, and an image reloaded from the address of its first load runs the handler
  for both loads. Still missed: an event of another type that fires before the page is read (`toggle` of an open `<details>`, the `focus` of an autofocus control,
  the events of animations and transitions, `progress` and `timeupdate`) and an event of the window that fires before its `<body>` is read. `<html>` and `<head>` fire none of the early events, so the early file's tag never
  stands ahead of the page's own `<head>` tag, whose attributes a script ahead of it would make the parser drop. The hint of `build` is one line, so its words changed;
  `build` counts the early file in its `Prepared` line; the file's text and name, and the `Bundle` line of a built site with a moved `on...=` attribute, are others at the next `build`;
  `check` does not take the early file for the page's own, `preview` and `dev` serve it as they serve the others, and `isFittedFile` knows it.
- A handler in an `on...=` attribute inside a `<template>` is moved as any element's is, and runs in a copy a script puts in the page. `build` left it where it was
  written and warned, since a script copies the template's content into the page and the copy held the attribute the policy of an installed site refuses; the
  early file of the entry below is the watcher that needed. The attribute leaves the tag, the element gets the marker `onorivon`, and the row is the early
  file's: a copy made with `cloneNode` or `importNode` carries the marker, and the file sets its rows as its first event passes. The file's tag stands in the head like any
  page's, never beside a template (a `<script>` written inside a template never runs, and one beside it is read where the template is, in a table, a `<select>` or
  foreign content): a page whose handlers are all in templates gets the file in the head, and a test asks it of 26 places a template can be written. A
  template that declares a shadow root (`shadowrootmode` `open` or `closed`, on it or on one that holds it) keeps its attributes where they are written, with a new
  warning in words that are true of it: no script copies that template, the browser makes its content the shadow tree of the element that holds it while the page
  is read, and the policy refuses the attribute there, so set the handler from a script, with `addEventListener`. The early file's `hear` now takes the elements
  of an event's path from `event.composedPath()` (from `parentNode` when an event has none), so an element of an open shadow tree is reached for an event that leaves
  the tree; for an element of the page itself the two are the same elements in the same order. Not reached, and said in `docs/site-policy.md`: an event that does not
  leave a shadow tree (`load`, `error`, `change`, `submit`, `toggle` and a click made with `new Event('click')` were measured) and a click in a closed tree. A
  formatting element the parser makes again in a later paragraph (`<p><b onclick="a()">x<p>y`) has the place and the attributes of the tag that was written, and the
  page is now read with that tag once: `build` stopped with `splices overlap` on such a page when the attribute was outside a
  template, and a template held two warnings for the same tag. A copy with no place at all (`<b onclick="x()"><p>text</b>`) was warned of at line 1 inside a template. The rows of a template count in the hint of the early file, and a page that holds one has one more hint line, `pageTemplateRows`, which says how many
  of the moved attributes are inside a `<template>`; the dev proxy prints it once for a page, whatever the count. `check` says a handler a build moves from a
  template as it says one outside, a problem, and one of a declared shadow root as the warning. Opened in Chromium, Firefox and WebKit, three rounds each, the same
  in all three: `/template/` of the proof project, where a script copies a template whose button holds `onclick`, puts the copy in the page and clicks it, read
  `dtv` as written, `dv` under the policy of an installed site with nothing moved, `dv` fitted before this entry, and now reads `dtv`. A new page, `/copies/`,
  reads `aabbcdefgijlnstvw` as written, `dv` under the policy with nothing moved and `dv` fitted before this entry, and `aabbdelsv` now: a second copy of one
  template runs its own handler at its first and at its second event (`aabb`), the `load` and the `error` of two images of a copy put in the page (`l`, `e`), a click
  in an open shadow tree (`s`), and the listener a script set on a button of a declared tree (`v`); not heard are the attribute of a declared tree (`w`), the same
  copy clicked in a closed tree (`c`), the `load` and the `error` of two images, a toggle, a change and a submit in an open tree (`i`, `j`, `t`, `g`, `f`) and a click
  made with `new Event('click')` (`n`). Every other page of the proof project reads what it read. `docs/site-policy.md`, `docs/cli-site.md` and the skill say what
  is moved, what is left and what is not heard.
- A handler moved out of an `on...=` attribute of an element is in place when a script fires its event while the page is read, and on a copy a script puts in the
  page. Only the events an element fires by itself were heard before the page was read, so a script that clicked a button the page held, as
  `document.getElementById('defaultOpen').click()` at the end of a page of tabs does to open its first tab, was quicker than the file that set the other handlers, and a copy
  (`cloneNode(true)`, then `append`) carried the marker and no handler. Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three, a page that
  clicks its button while it is read, at the window's `load`, on a copy put in the page, on a hidden row copied, shown and added, and on a copy never put in the
  page read `acdlor` as written, `d` under the policy of an installed site with nothing moved, and `dl` fitted by `build` before this entry: the click while the page
  was read, on the copy and on the row did nothing. It now reads `adlor`. Every row of an element, whatever its event, is the early file's, as are those of `<html>`, `<head>` and the window. The early file listens on the document in the capture phase for each type its rows name, for as long as the
  page lives, where it took its listeners off once the body was read: when an event passes it sets the rows of that type on the target and on each element that
  holds it, once for each element (a click on a `<span>` inside a marked `<button>` reaches the button, with the button as `this` and the span as the event's
  target), and the browser runs the handler for that very event. What it set or left alone is kept by element in a `WeakMap`, so a removed element is collected, a copy
  is another element and is set as its first event passes and again as the second runs it, and a handler that took itself off (`this.onclick = null`) is never set again,
  not when the page has been read either; a function a script assigned before the first event is left alone, as it was. The file sets every row of every element in
  the page when the page has been read (`DOMContentLoaded`), so that a script that reads `element.onclick` afterwards sees a function; it shares no name on the window
  and no property on an element. The `Prepared` line counts the files that hold rows. The list of types is gone, since the types are those of the rows, and the words of
  the hint changed. Measured the same way, a new page of the proof project, `/heard/` (a click on the child of a marked button, a handler that takes itself off, a
  function a script assigned first, a copy put in the page), reads `dkkmttz` as written, `dmz` under the policy alone and `dkmtz` fitted before this entry, and now
  `dkkmttz`; the pages of the proof project the early file was proven on read what they read. Still not heard: an event fired at a copy a script never puts in the
  page, which nothing on the document can hear (`docs/site-policy.md` says so under what no tool says), and a handler inside a `<template>`, which the entry above moves.
  `docs/site-policy.md`, `docs/cli-site.md` and the traps page of the `orivon-web3site` skill say what is heard and what is not.
- A handler moved out of an `on...=` attribute is the event handler of its element, as its attribute was. The files `build` and `dev` write for a page's
  `on...=` attributes now assign the row's own function to `element.onclick` (and `onerror`, `onload`, and so on), with no wrapper, where they added a
  listener, so a browser's rules for `this`, the argument, the result and a later assignment apply to it. `this.onerror = null` or `this.onload = null` in the
  handler now detaches it: the guard of `<img onerror="this.onerror=null; this.src='fallback.png'">` with a fallback that is missing asked for the fallback at
  every error with no end, and `<link rel="preload" onload="this.onload=null; this.rel='stylesheet'">` ran at both loads. A function a page script assigns later
  replaces the row's, and `element.onclick` reads it. An element with no property of that name (`onfocusin` in Chromium), or whose property reads neither null nor a
  function (a `<form>` that holds a control of that name), gets a listener; one whose property a script of the page assigned before the file ran keeps that function,
  and the row is not set (a null a script set on purpose is not told from one it never touched, so that row is set). A handler of the window (`<body onload>`,
  `onerror`, `onbeforeunload`) was a listener, since a file at the end of the body could not tell what the head assigned to `window.onload` and what the body will;
  it follows a browser's rule for its result: a `beforeunload` that returns a value that is not null cancels the event and, when no other listener gave one, the
  value is the text the person is asked with, and an `error` event is called with the message, the file, the line, the column and the error, and `true` cancels
  it. Still different from the attribute: its scope chain (`document`, the form and the element as bare names); and, in the script that puts a copy in the page, the order
  against a listener that script adds to the copy, which runs first, since the handler is set when that script ends (the Changed entries on the early file say when) and a
  property joins the list when it is first set. For an element of the page's source the handler is set as the element is read, so a listener a script adds runs after it,
  as it did after the attribute. The words of the hint of `build` changed, and
  the file's text and name, so the `Bundle` line of a built site with a moved `on...=` attribute, change at the next `build`.
- `build`, `dev` and `check` say an `on...=` attribute inside a `<template>`. The content of a template is inert, so the attribute was left where it was written
  and nothing was said, yet a script that copies the template into the page (`template.content.cloneNode(true)`, `importNode`) makes a copy that holds it, and the
  policy a registered site is served under refuses it: the button did nothing. Each such attribute is now one warning, with the line it is written on, the element
  and the attribute named, saying that it stays where it is written and what to do: set the handler from the script that copies the template, with
  `addEventListener`. Nothing is moved for it, so the page is the same bytes and no file is written; a page whose only handlers are in templates has no early
  file, and one with handlers in and out of templates gets its file for the ones outside and the warnings for the ones inside. A blank value and
  a name that is no event are not said, and an attribute on the `<template>` tag itself, which is an element of the page and not its content, is moved as any
  element's is. Opened in Chromium, Firefox and WebKit, a page whose script copies a template that holds `onclick` and clicks the copy runs the
  attribute when no policy is set and does not under the policy of an installed site; a handler set on a copy with `addEventListener` runs in both. A handler in markup a script writes at
  run time (`innerHTML`, `insertAdjacentHTML`) meets the same policy and no tool can say it, since nothing in the built folder shows it; `docs/cli-site.md` and the
  `orivon-web3site` skill say so. `readPage` lists what the content of templates holds apart from `elements`, which stays what `querySelectorAll` lists.
- `build`, `dev` and `check` say three kinds of script that nothing moves and the policy a registered site is served under refuses: the text of a `<script>` of an
  inline `<svg>`, a `<script>` with text inside a `<template>` (a script that copies the template into the page makes a copy that holds it), and a `<script>` whose
  address is a `data:` address. `build` moves the inline scripts of HTML only and reads no script in a template, and the rule of `check` for a script of another host
  needs a host, which a `data:` address has none, so each was left where it was written and nothing was said, yet none of them runs once the site is installed. Each
  is now one warning, with the line of the script's start tag, saying that it will not run in Orivon and what to do: write the script in a file of the site and name it
  in the script's `href` (an `<svg>` script), in its `src` (a script in a template, `href` for an `<svg>` script there) or in the attribute that held the `data:`
  address. Nothing is moved for any of them, so the page is the same bytes and no file is written; a page that has all three and an ordinary inline script and an
  `on...=` attribute gets its files for the last two and one warning for each of the three. A script that names a file of the site, a block of data, an import map (which
  has a rule of its own), an empty script, text under a `src`, and any scheme but `data:` are not said; the scheme is read as a URL parser reads it (leading blanks,
  any case, a tab or a line break inside), the text of an `<svg>` script is its text nodes as the HTML parser makes them (a CDATA section counts, a tag written in the
  text does not), and the `href` of an `<svg>` script wins over its `xlink:href`, as in SVG 2. A page whose `<base>` points outside the site is left as written, and says
  only that. Opened in Chromium, Firefox and WebKit as written, three rounds each, a page with the text of an `<svg>` script, an `<svg>` script that names a file, a
  template with a script with text and one with a script that names a file, a template with an `<svg>` script that names a file, all copied into the page by its
  script, and a `data:` script, runs all six scripts and reaches the end of its own, which its marker reads as `dfgswxz`; under the policy of an installed site the same
  page reads `dfgs`: the three said are the three that stopped, and the three remedies named are the three that run. `readPage` gives a `<script>`'s text beside its attributes.
- `build`, `dev` and `check` say two more things that nothing moves and the policy a registered site is served under refuses. A frame whose page is written in its `srcdoc`
  is under the policy of the page that holds it, so an inline script or an `on...=` attribute in that page does not run, and `build` read the attribute's value as text and
  moved neither; and `object-src 'none'` refuses every `<object>` and `<embed>`, the site's own files included, so each shows nothing. Each is now one warning. For a
  `srcdoc` it is at the line of the attribute, names what the page holds (a script with its text in it, an `on...=` attribute, or both) and says to write the frame's page in
  a file of the site and name it in `src`, so that `build` fits it as any page. For an `<object>` with a `data` and an `<embed>` with a `src` it is at the line of the tag and
  says to show the file in an `<iframe>` or an `<img>`; for an `<object>` it adds that what is written between its tags is shown in its place. Nothing is moved, so the page
  is the same bytes and no file is written. The page in a `srcdoc` is read as a page (an `<svg>` script counts, an HTML script that is never closed does not): a script that
  names a file of the site, a block of data, an empty script, a blank handler, text, a `<template>`, an import map and a `javascript:` address in it are not said, nor is an
  `<object>` with no `data` or an `<embed>` with no `src`; a frame, an `<object>` and an `<embed>` inside a `<template>` are said, since a copy holds each. A page whose
  `<base>` points outside the site is left as written and says only that. Opened in Chromium, Firefox and WebKit as written, three rounds each, a page with a frame whose
  `srcdoc` holds an inline script, a frame whose `srcdoc` holds a script that names a file of the folder, a frame whose `src` is a page of the folder with an inline script, an
  `<object>` of an `<svg>` file of the folder with a text written inside it and an `<iframe>` of the same file, reads `dfmosy` (the `<object>` shows the file); under the policy
  of an installed site it reads `bdfms`: the inline script of the `srcdoc` frame and the `<object>`, the two said, stopped (the text written inside the `<object>` is laid
  out instead), and the frame that names a file, the page with an inline script once `build` has moved its script, and the `<iframe>` of the file all run.
- `docs/site-folder-pages.md`, Pages in folders: what Orivon answers, in `preview` and in an installed site, for a second page built as `about/index.html` (no
  framework, Astro, Nuxt, Next.js with `trailingSlash: true`, SvelteKit with `trailingSlash = 'always'`) and as `about.html` (Next.js and SvelteKit by default),
  measured by opening seven builds. A folder page shows at `/about/` and `/about` moves to it; a file page answers `/about` and `/about/` with the first page,
  and SvelteKit's entry at `/about/` shows no script and no style. A `fetch` of `/about` follows the move and reads 200 in `preview` and 302 installed, so the
  page says to ask for `/about/`, which reads 200 in both. Nuxt's router rewrites a typed `/about/index.html` to `/about`. It says what was not measured: a
  release, Windows and macOS, `ssr: false`, `hashMode`, a folder page with a path setting and a route with a dot. The README lists it and counts twenty-four
  developer pages, and `docs/site-routing.md` and `docs/site-frameworks.md` point at it.
- `docs/site-policy.md`, What Orivon runs in a page of a site: the policy a registered site's pages are served with (the script sources `check` reads, and the other
  directives as the sync recorded their source), what `build` and `dev` move (an inline script, an `on...=` attribute), what they leave as written and say (an import map,
  a `javascript:` address, speculation rules, an `on...=` attribute or a script inside a `<template>`, the text of an `<svg>` script, a `data:` script, a `srcdoc` frame that
  holds a script, an `<object>` and an `<embed>`, a `<base>` outside the site) with what each warning says to do, what no tool says (an `on...=` attribute in markup a script
  writes, a dynamic `import()` of a `blob:` or a `data:` address), and what runs. Each row is as it was opened in
  headless Chromium, Firefox and WebKit, as written and under the policy of a registered site with no grant. The page says what
  was not measured: Orivon itself for the refusals, a release, Windows and macOS, a PDF in a frame. A test holds it against the code: every
  warning of `build` that starts `page` is named or left out with a reason, the ten things `fitPage` leaves and the two it moves are asked of `fitPage`, the levels of `check`
  of the command, and the policy's lines of the source the sync recorded. The README lists it and counts twenty-five developer pages; `docs/site-checking.md` points at it
  in place of its paragraph on what `build` leaves, and `docs/cli-site.md` and the `orivon-web3site` skill link it. No command and no word it prints changed.
- The files `build` and `dev` write for a page's `on...=` attributes run nothing that the name of the page or an attribute that is not code says, and the rows in
  them cannot read or change the file's own names. Each file named the page in its first line, a `//` comment, as the page was named, so a page named with a line feed,
  a carriage return, U+2028 or U+2029 followed by code and `<!--` (which makes the rest of that line a comment, so the file still compiled) ended the comment and ran
  that code in the page's own file, in the early file. The name is written as
  `encodeURIComponent` writes it, which holds none of them and nothing that starts a comment, and a name of letters, digits and `-_.!~*'()` reads as it did. In `dev`,
  a request whose decoded path holds a control character (U+0000 to U+001F, U+007F), U+2028 or U+2029 is passed on as the dev server answered it and fitted by nothing,
  with one warning ("has a control character, U+2028 or U+2029 in its address, which no page of a site has"): no page of a site has such a name, and the line the proxy
  prints about a path is as bounded as it was. The functions of the rows are made at the top level of each file and passed to the function that sets them, where they
  were made inside it, so a name an attribute calls that the file also held (`rows`, `types`, `targets`, `set`, `read`, `done` or another) is the page's own, as
  it is for an attribute that stays in the page, and a row cannot read or change what the file keeps; the files' text and names change at the next `build` or `dev`. A
  value that is not code, tried as the body of a function with Node's compile-without-running (the element's handlers take `event`, the window's `onerror` takes five
  parameters) and never run, stays where it is written (inside a `<template>` too), with one warning that has its line ("fix its code, or remove the attribute"), and the other attributes of the
  page are moved as they were: a value such as `go(` made the whole early file a syntax error, so no handler of the page ran, and one that closes the function and opens
  another (`}); other(); (function () {`) ran its middle part when the file ran. Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three, a new
  page of the proof project, `/bad/` (a button whose attribute is not code beside one that is, both clicked while the page is read and at the window's `load`), reads
  `dlo` as written, `d` under the policy of an installed site with nothing moved, `d` fitted before this entry (neither ran), and now `dlo`; `/scope/` (a page whose
  global functions `done`, `read` and `set` are called from attributes, names the files used inside) reads `drs.` as written and now, and `EE.` fitted before; every other page of the proof
  project reads what it read. `check` says "run `orivon-sdk build` again" about an `on...=` attribute only when `build` would move it, and says an attribute that is
  not code as one `build` leaves; `docs/site-policy.md` has a row for it under what `build` leaves, and says so.

### Changed

- The pages say the packages are on npm, where they said they were not and told a reader to `npm link` from a clone: the quick start of `README.md`, `docs/getting-started.md`, `docs/site-getting-started.md`,
  `docs/site-manifest.md`, `docs/testing.md`, `docs/versioning.md`, the README of each package and of the `site`, `name-resolution`, `protocol`, `tunnel` and `network-node` templates, and the two skills now give
  `npm install --global @orivon/sdk` for the command line and `npm install --save-dev @orivon/integration`, `@orivon/standards` or `@orivon/site` for what a project imports. A page that runs the command line from
  a clone says so beside the install. The pages that told a project to set `allowImportingTsExtensions` because a linked package is TypeScript source no longer say it: an installed package carries its compiled
  files and declarations. `PRE-RELEASE.md` says the repository is public and the packages are on npm, and keeps what holds until Orivon's own release: the browser that runs integrations is the pre-release one,
  links into Orivon's repository may answer 404, and `SOURCE.json` says `"published": false`. A test reads every page and fails on a sentence that says a package is not on npm or links one from a clone.

- Every page installs the command line the way the Web3sites page does: `npm install orivon-sdk` in the project, then `npx orivon-sdk <command>` for each command a reader types in a code block (the README, `docs/`, `skills/` and the templates' READMEs), where they said `npm install --global @orivon/sdk` and a bare `orivon-sdk <command>`. The two skills' copy command reads the skill's folder where an installed `orivon-sdk` leaves it, `node_modules/@orivon/sdk/skills/<skill>`. A test fails on a page that installs `@orivon/sdk` or installs globally, and on a bare `orivon-sdk <command>` line in a code block that is not what `help` or a command prints.

- `build` and `start` stop a React Router project (framework mode) whose `vite.config` lacks `orivon()` of `orivon-sdk/vite`, as they stop SvelteKit, Nuxt and Astro: when the project's own
  code imports a Node or Electron module and its commands are React Router's own, they read the config before they run the command and end with one problem that names the first such import as
  the code writes it, the config, the line where the plugin goes and the line to add (`put orivon() in the plugins of the config, before reactRouter()`). Before, `react-router build` ended 0
  and Vite wrote an empty module for the import (`const n = {}` in the built page, measured with React Router 8.5.5 and Vite 7.3.8), so the page broke where it used the import, and nothing said
  why: the built script holds no marker the check after the build reads. With the line in `plugins`, in front of `reactRouter()` or behind it, the built page holds the shim's module. The row of
  the conformance suite that holds the Frameworks page's sentence about the plugin line runs a React Router project too. 432 rows before and after, none expected to fail.
- `withOrivon` sets `trailingSlash: true` where the configuration writes a static export and sets none, so Next.js exports each route as a folder with its `index.html`
  (`about/index.html`), which Orivon opens at `/about` and `/about/` and a static host at `/about/`. Next.js exports `about.html` by default, which Orivon opens at `/about.html`
  alone: a typed or reloaded `/about` showed the first page there, and a static host answered 404. A configuration that sets `trailingSlash` itself keeps it, and for `false`
  `build` says after it ran that it kept it and what a route is then (`adaptersNextFlat`); the check that stops `build` and `start` for a setting still missing asks for no
  `trailingSlash`, and `init` writes the same `next.config` as before. The way to open a site under a path (`assetPrefix: '.'`) needs the route as a file, so `init`'s line for
  Next.js, `site-frameworks.md`, `site-routing.md`, `site-folder-pages.md` and the skill's trap now say to set `trailingSlash: false`, where they said to leave it at its default,
  and `site-start.md` and `init`'s routing line say what `withOrivon` sets. The conformance suite holds the Frameworks page's sentences for the routes (two rows: the setting
  `withOrivon` adds and leaves, and a built two-route project that writes `about/index.html` and answers `/about` with a move to `/about/` through the browser's own decision, then
  `about.html` under `trailingSlash: false`, with the line `build` says) and for what needs a server (three rows, each a build with Next.js: a `GET` route handler with no
  setting, with `force-dynamic` and with `force-static`; a server action, and `cookies()` with `headers()`; and middleware). 424 rows before, 429 after, none expected to fail. The smoke CIDs of
  `web3site-next` and its twin (`smoke.jsCid`) are frozen again.

- `build` places the visitor page's text for a visitor with no JavaScript first in `<body>` without the newline `noscript.html` ends with, so that no text node of the SDK's
  stands before the page's own first node: `fitPage` leaves the white space at the two ends of `firstInBody` off. A Next.js page, which React 19 hydrates node by node,
  found that newline where it expected its first element, so every built page logged `Minified React error #418` and the browser drew the whole document again. One new test
  file holds it (`packages/sdk/tests/page-first-node.test.ts`): the first node of `<head>` and of `<body>` that is the page's own is the same in the page as a framework wrote it
  and as `build` fitted it, for pages in the shape of each framework's and, where `ORIVON_SDK_FIXTURE_MODULES` names the packages, for the page of each of the eight framework
  templates. Every built page is one byte shorter, so the CIDs the smoke freezes move: `site`, `web3site-react` and its twin, `web3site-vue` and its twin (`smoke.jsCid`),
  `web3site-svelte` and its twin, and `web3site-next` and its twin (`smoke.jsCid`); the `site` template's `index.html` has one newline after its `<noscript>`, where it had two,
  which is what `build` writes into the same page, and the two entries the browser tests of `@orivon/site` serve
  (`packages/site/tests/browser/built-entry*.html`) are written again from it.
- `build` and `start` put the classic inline scripts of a page that run one after another into one file, where each was a file of its own, and name the file by its text
  alone (`inline.<12 hex>.js`) where the name began with the page's (`index.inline.<12 hex>.js`), so the pages of a folder that hold the same scripts share it. A browser
  waits for each `<script src>` in turn, and a page of Next.js writes a dozen small scripts for its data. A script goes into the file of a run when it only runs
  expressions (no top-level `function`, `let`, `const`, `var` or `class`, no `"use strict"`), reads nothing of where it stands (`document.currentScript`,
  `document.write`, `document.scripts`, a search for a `script` element; a word inside a string is no read) and, unless it is the first of its run, has no attribute but
  `async`, `defer`, `integrity`, `nonce`, `language` and a classic `type`. Between two scripts of a run stand only whitespace, comments and scripts that a page does not
  place in order (`async`, `defer`, `type="module"`); a script that loads before the next, a style sheet, any other element, text, a block of data or an import map ends
  the run, and a module is always a file of its own. Each script stands in a block of its own in the file, and one that throws is reported with `reportError` and does
  not stop the next, as it would not in a file of its own. The text of the file must compile as one script, or its scripts stay apart. The first example of the Web3sites
  page, built for Next.js 16.5.1, went from 42 files and 822,892 bytes to 25 files and 816,730 bytes: its three pages held 19 inline scripts, which are two files, one of
  them shared by `404` and `_not-found`; the committed Next export of the tests, three pages in three folders, from 9 inline files to 6. The frozen CIDs of `web3site-next`
  and `web3site-next-js` moved, and the bundle hash of every site that moves an inline script. `check` reads the new name as the SDK's own address, and `isInlineFile`
  tells it. `docs/site-policy.md` has the rule, and `docs/site-frameworks.md` no longer says that the scripts of a Next.js page are files of their own.

- The problem `build` and `start` print when a SvelteKit, Nuxt or Astro config lacks the plugin line names the module as the code writes it (`imports 'node:http'` for
  `import http from 'node:http'`, `'http'` for `from 'http'`, `'electron'` for Electron's own), where it named every Node module without its `node:` prefix. The module
  is read from the file at the place detection found it, and the problem names the first import of the project's own code, where it named the first use.

- `init` and `docs/site-frameworks.md` say for SvelteKit what builds: `@sveltejs/adapter-static` with `router: { type: 'hash' }` in the options `sveltekit({ ... })`
  takes in `vite.config.ts`, and no `export const prerender = true`. The hash router turns server rendering and prerendering off, and SvelteKit stops the build for
  that line under it (`router_hash_page_options`, kit 3.5.3 and 2.70.4); only the default router needs it, and the adapter stops that router without it. `init` printed
  the line for every SvelteKit project, so the settings it printed and the hash router the Frameworks page asks for stopped `build` together. The conformance suite
  holds the Frameworks page's SvelteKit section against these words (four rows: the three settings that build together, the router and the line, the hash router and
  the code of a component that never runs at build, and `orivon()` as a plugin of Vite), the page's sentences for Nuxt and Astro (the line goes in the `vite` option of
  their configuration; Nuxt's inline import map is refused once the site is installed or holds a grant) and Angular (`init` sets `out` to `dist-orivon` since
  `ng build` writes into `dist/`) in three rows, and the Web3sites page's folder `build` writes and `preview` serves in one. 408 rows before, 416 after, none expected
  to fail. `docs/site-frameworks.md` has the steps for the hash router and for the default router, and what was seen with kit 3.5.3.
- `start` keeps Astro's dev server in the foreground where an AI agent runs it. Astro 7 starts `astro dev` in the background and exits 0 when its environment holds an
  agent's variables (`CLAUDECODE` among them), so `start` said `Your dev server exited with 0` and closed its proxy. `start` now gives the command of an Astro project
  `ASTRO_DEV_BACKGROUND=0`, the value Astro reads as a foreground server, unless the caller set the variable; `build` passes the environment as it is, since `astro build`
  has no such switch.
- `start` prints the same ready line for every framework, `Web3site ready: open http://127.0.0.1:4780 in Orivon`, alone on its line. Only the frameworks the SDK runs
  itself printed it; a project whose own command is its dev server (SvelteKit, Nuxt, Astro, Angular, any `start.command`) printed `Open ... in Orivon and answer its
  question once. Ctrl+C stops both.`, and that line is gone. What Ctrl+C ends is the line after it: `Ctrl+C stops this proxy and your dev server.`, or `Ctrl+C
  stops this proxy and leaves your dev server running.` with `--no-run`.
- The desktop window `init --desktop` writes runs the built page, and its relative paths land in a folder of the app's own. The window was blank in React,
  Vue and Svelte alike: `main.cjs` loaded `dist/index.html` from a file, and Chromium refuses the module script Vite writes on a page loaded from a file,
  with or without `crossorigin`, while `webSecurity: false` would run it and open the window to every file. `main.cjs` now registers `app` as a standard,
  secure scheme before the app is ready, answers it from `dist/` alone (a path that leaves `dist/`, a file that is not there and a folder answer 404, and
  the page itself is at `app://dist/index.html`), and loads that address with web security on; a link to another site still goes to the person's browser, and
  the app's own scheme counts as inside. In Orivon the two `protocol` calls do nothing. It also makes `app.getPath('userData')` the working folder, once the
  app is ready and before the window opens, so `writeFile('note.txt', text)` lands there and no longer in the folder the app was started from (where
  Orivon puts it too, the site's private folder); the window's `process.cwd()` follows, as measured in Electron 44.9.3. In Orivon's page, which has no
  `process.chdir`, nothing is done. `docs/site-desktop.md` and the templates'
  README rows say so; the Web3sites page's note about `init --desktop` says it is for a React, Vue or Svelte Web3site (two new rows: that note, and the sentence that `note.txt` is in a folder of the site's own). The new
  `desktop-main.test.ts` runs the main file of each of the six templates against a stand-in for `electron`: the scheme is registered before the app is ready,
  the window loads it, a path outside `dist/` is refused, the working folder. A run in Electron itself is not part of the suite.
  The pages the suite reads are synced from the docs checkout again, with that note. 408 rows before, 410 after, none expected to fail.

- A listen or a bind of port 0 is covered by any port or range the file's list holds, under `net.tcp.listen.local`, `net.tcp.listen.network`,
  `net.udp.bind.local` and `net.udp.bind.network`: the free range detection declares for it (`49152-65535`) is no longer added beside a list that writes a
  port or a range, so the manifest holds what the file writes there and Orivon picks the port inside it. With `"local": ["9100-9110"]` a server on port 0 got a
  port of `49152-65535` and none inside the range, as detection's entry stayed beside the file's. A list that holds no port (`[]`) still gets the free range,
  and with `detectPermissions` false a port 0 beside such a list is the warning that names its line. The Permissions block prints the file's rows and no free
  range beside them. `docs/site-start.md` says so.

- `check` reads a `*` host and a `*.example.com` host as Orivon does: they never reach this computer or an address that is no public one. A page that loads an
  image, a video or a font from `localhost`, a name under it, `127.0.0.1`, `[::1]`, `192.168.1.5`, `10.0.0.1`, `169.254.169.254` or any other loopback, private,
  link-local, carrier-grade NAT, multicast, broadcast or reserved address, in any spelling, now warns that its manifest does not declare the server when only a
  `*` declares it, where it said nothing and Orivon refused the load; a pattern that writes the host (`localhost:443`, `192.168.1.5:443`) declares it. A name that
  is none of those is still reached by a `*`, since whether it resolves to a private address is known only when the page asks. The rule is one function,
  `wildcardReaches` of `src/rules/host-pattern.ts`, read by the reach rule `check` runs and by the manifest `start` and `build` compose, which keep a detected
  server of this computer or a private address beside a `*` for the same reason. `docs/site-manifest.md` says so.

- A `*` host, a `*` port and a range no longer stand for a reserved port, in `orivon.json` as in the browser: mail, DNS, remote access and IRC (the
  ports the Orivon it targets recorded, `reservedPorts`) are reached only by a pattern that writes the port as one number, whatever its host. A
  detected `irc.libera.chat:6667` beside `"*:*"`, `"*:6660-6699"`, `"*.libera.chat:*"` or `"irc.libera.chat:*"` stays in the manifest and its row in
  the Permissions block stays at the line of the code, where it was dropped as covered and the browser then refused the connect; `"*:6667"` and
  `"irc.libera.chat:6667"` cover it. With `detectPermissions` false that use is the warning that names its line and the host and port to write, and
  `check` warns of a server a page loads on a reserved port that only a wildcard declares, the same warning as for any server the manifest leaves out.
  An Orivon synced before the ports were recorded reserves none. `docs/site-manifest.md` says so.

- The Permissions block `start` and `build` print follows the manifest that adds a list of `orivon.json` to what detection finds: each entry of the
  file's list is a row at its line of `orivon.json`, and an entry detection found that the list does not name stays a row at the line of the code that
  asks for it (the page's `"connect": ["*:6697"]` is followed by `net.tcp.connect irc.libera.chat:6667 ... main.js:5`), where the block hid every row of a
  capability the file wrote at. An entry the list names (`irc.libera.chat:6667` under `*:6667`, or written as it is) is one row, the file's. A value
  that is no list (`fs.quotaBytes`) is still the file's row alone, and with `detectPermissions` false the block is the file's rows alone.
  `docs/site-start.md` says so.

- A list in the `capabilities` of `orivon.json` is added to what detection finds, where it replaced it, so a developer writes only what the code does not
  show. The manifest holds the file's entries in the order written and then each detected entry the file's list does not name, in each list there is: hosts
  (`net.https.connect`, `net.tcp.connect`, `net.udp.send`), ports and ranges (`net.tcp.listen`, `net.udp.bind`), schemes (`protocols`) and origins
  (`web.embed.origins`). A host pattern of the file names the detected hosts it covers, by the one reader of a host and the port rule (`*:443` is not
  followed by `api.example.com:443`, `*.example.com:443` is followed by `example.com:443` and not by `a.example.com:443`), and a port or a range names the
  ports it holds whole; `localhost`, a name under it and a private or loopback address are named only by a pattern that writes that host, since a wildcard
  never reaches them. A value of the file that is no list (`fs.quotaBytes`, a `true`) is still the manifest's, objects still merge member by member, and
  with `detectPermissions` false the manifest holds the file's capabilities alone, which is how to drop what detection finds. The warning for a use the
  capabilities of `orivon.json` leave out no longer fires for a list; it fires with `detectPermissions` false, and where the file writes a value that is no
  object on the way to the use (`"net": { "tcp": [] }`). A FreeTube build that declares only the hosts its answers point to keeps the three hosts its code
  names.

- A server a site's pages or scripts name is declared by a `*.example.com` of `capabilities.net.https.connect` when its name has one label or more
  before `example.com` (`a.example.com`, `a.b.example.com`), after the lower-casing and the dropped root dot every host gets, and the domain itself is
  not (`example.com` is warned of as undeclared), nor is a name under `localhost`. A host that writes `*` any other way declares nothing, since the manifest may not write it. `docs/site-manifest.md`
  says so, where it said `*.acme.dev` matches nothing.
- `build` keeps a `.gz` or `.br` file that has no plain file beside it, as it keeps a `.tar.gz`, and names it in a warning (`kept as it is, with no
  notes.json beside it`); it left such a file out of the site, where a lone `backup.json.gz` is a file the site means to ship and its plain name was
  never there. A copy beside its plain file (`app.js.gz` beside `app.js`) is left out and counted as before, an Electron app's files are untouched,
  and a gateway still hands the kept file back compressed, which the warning says.
- A package's `browser` field is followed by the Vite plugin as detection follows it. A package whose field turns a built-in off (`"fs": false`)
  or maps it to a file of its own gets that, as a plain Vite build gives it, where the plugin sent the name to the shim: the shim's `fs` was in the
  page and the package ran it, while detection read the field and declared no `fs` for the package, so its calls were refused at run time with no
  warning. A name the field does not mention, a name written with `node:`, the project's own code and a server build go as they went.
- A note of the support report that names the call's first argument reads `<argument>` where the code does not write the argument as a value,
  not `it`: `does nothing: <argument>:// is not served` and `the person chooses which site opens <argument> links` read as the placeholders they are
  where they read `it:// is not served` and `opens it links`, and the notes of `fs.writeFile`, `dns.lookup` and `crypto` keep reading well.
- The support report prints no `? unknown` line for a method every object or function has, read off a module (`buffer.hasOwnProperty`,
  `stream.call`): such a name is the language's, and no table has a row for it. A row the table has under such a name still speaks, and a name
  that is data (`app.name`) is still reported where the table has no row.
- A site's name, where `orivon.json` writes none, is the `productName` of `package.json` before its `name`, as Electron names an app: the person is
  asked about "FreeTube" and "Actual", not "freetube" and "desktop-electron". The id still comes from the name. `docs/site-manifest.md` says so.
- The support report of `start` and `build` prints less of a large project. A row is printed for each function the project's own code uses
  (anything outside `node_modules`) and for each function that does not work at all, wherever it is; what else a package uses is one line for
  the package, `ws: 4 functions work slightly differently`, counted by function, with the functions the table has no row for counted
  in the same line, and a line under the summary says `--full` prints a row for each. The summary and its counts are of every row and the exit code
  is unchanged. `start --full` and `build --full` take the flag; for a folder `start` loads as it is, which has no report, it is a usage error.
  `docs/site-start.md` has the bullet.
- In Orivon, the page that holds a site waiting for its permissions says what to do after a decline where the site is served. On a published
  address, where Orivon keeps a decline until the person asks for the question back, its line is "It needs them to run. If you declined them,
  open Site settings in Orivon's Settings, press Ask again beside this site under Web3sites you refused, then reload this page." Served from this
  computer (a loopback host, as `start` serves it, or a `.eth` name over plain http), where Orivon asks again at the next load, it still says to
  reload. `core.js` adds `isLocal(place)` and the word `needsLocal`; `docs/visitor-page.md` quotes both lines.
- `start` with an Electron app's own dev server (`electron.start`) holds an HTML answer at a route behind the boot as the first page, as
  Orivon answers the built site there, so a reload at `/budget` keeps the main process: a route is an address whose last part has no dot
  and that is no file of the page folder, nor a folder of it with an index page. `build` and `start` bundle the scripts of a page
  `electron.page` does not list with their own modules, as a plain site's are (`shimModules: 'bundled'`): no boot loads the runtime
  before such a page, and its scripts threw where they asked it for a module. A script that a listed and an unlisted page share is
  bundled once for each.
- A process an Electron app lists (`electron.processes`) is bundled with what its main process is: the values and aliases the app's own
  build gives main (read from its config, `harvest.ts`), a member of `globalThis` for each name nothing declares, and a module that throws
  by name for a package that loads a native addon through `bindings` or `node-gyp-build`, each said at its line. A process that read such
  a constant failed with no word, and one that loaded an addon failed where main would have been told.
- `desktop-both.test.ts`, which runs where `ORIVON_SDK_FIXTURE_MODULES` names Vite and the frameworks, holds what `build` writes for a project
  `init --desktop` made: the Web3site's page starts the script the project's own build wrote, the file the desktop app loads, and no second
  script is made of it, since it asks for each Node module by name when it runs (`vite-desktop.ts`). It expected a second script, which `build`
  stopped making once a script whose only uses are the page's own functions is left as built.
- In a project that installs `orivon-sdk`, the global `orivon`, bare or on `window` or `globalThis`, is typed possibly `undefined`, as the contracts
  declare it, since it is `undefined` in any other browser: a call needs a check first, or the import `import { orivon } from 'orivon-sdk'`, which is
  typed `Orivon`. The framework templates still name `orivon-sdk/globals`, which types `window.orivon` in a file that imports nothing.
- Detection reads `orivon` imported from `orivon-sdk` or `@orivon/site` (by name, renamed, or through the namespace) as the page's `orivon`:
  `import { orivon } from 'orivon-sdk'` and `orivon.fetch(...)` add the `fetch` permission, as the global does. An `orivon` another package exports is
  not read.
- The Orivon functions page says to import `orivon` from orivon-sdk, that the browser also gives every page `window.orivon` for a page with no build
  step, and that outside Orivon each function rejects with a message that names `isOrivon()`, and each example that calls `orivon.` starts with the
  import. The framework templates' smoke puts the first example in the page component with its import at the top of the file.
- `init` in a Next.js project that exists writes `framework` alone, as `init` does in a new one, so `start` and `build` make it through its own
  Next.js and `withOrivon`: `init` wrote its `build` and `start` commands, and a page that imported a Node module stopped with Next.js's
  `Module not found: Can't resolve 'fs'`. `start` and `build` check the project before Next.js runs and stop with each setting still missing, the line
  to add named, and with the Next.js it lacks beside them; `init` says in one line how many settings are still missing, and in which files. Once
  they are added, the project builds as a new one does. A Next.js project whose `orivon.json` writes `build` is still made by that command. The
  routing line `init` prints for Next.js says that `withOrivon` sets `images.unoptimized` where the configuration names no image loader.
- `build` leaves source maps out of the site unless `orivon.json` sets `keepSourceMaps` to `true` (a new key, default `false`). A file whose name ends
  in `.map` and that holds a source map (JSON of revision 3 with `mappings`, or an index of them) is not shipped, and one hint says how many were left
  out and how large they are; a `.map` that holds anything else is a file of the site and stays. A script that names a map keeps that line as its
  build wrote it (`//# sourceMappingURL=app.js.map`), so developer tools ask for a file the site does not hold. Where the key is `true`, the maps of the
  project's own build are shipped, and `build` writes a map beside each script it bundles itself (`main.<hash>.js.map`), named in the script's last
  line, with its sources named as the bundle's own comments name them (`src/main.ts`, `node_modules/@orivon/shim/...`) so one source gives one map
  wherever it is built. The map of a script the build no longer ships goes with it. `docs/site-publishing.md` has the section.
- `build` minifies what the SDK bundles itself: an Electron app's main process, preload and processes, and a script of a page that loads a Node
  module or `electron`. The names of functions and classes are kept (`keepNames`, about 4% of the minified size), so a stack trace names them
  as it does in the readable bundle and a position in it is a column of one long line. `start` writes the same scripts readable, with a comment
  above each module that names its file. The notice of a package that asks for one stays at the end of the file. A main process or a preload is
  bundled once to read what it needs (a name nothing declares, a package that loads a native addon) and once more minified; the readable
  bundle is no file of the site. A script a framework's own build writes is left as that build wrote it. `docs/site-publishing.md` has the
  section.
- A listen or a bind is declared under the key Orivon asks the person for at its host. A server or a datagram socket on no host, on `0.0.0.0` or on
  `::` is `net.tcp.listen.network` or `net.udp.bind.network`; one on `127.0.0.1`, `localhost` or `::1` is `local`. A port 0, or none, is the
  ports a system hands out for one, `49152-65535`, under the key of its host, with no warning. A host the code does not write (read from a
  setting) is declared under `local`, the narrower reach, with a warning that names `network`, the key to widen to; one other address
  (`192.168.1.20`) is a warning alone, since Orivon opens a port on this device or on every interface. A person who grants `local` alone still
  runs a server that asked for `network`, on this device only. A detected range is covered by a written range that holds it whole (`1024-65535`
  covers `49152-65535`). A torrent client such as WebTorrent Desktop declares `net.tcp.listen.network 49152-65535` and
  `net.udp.bind.network 6771` from its code.
- The TypeScript templates name `orivon-sdk/types/electron` where they name `orivon-sdk/globals`: in `types` of `tsconfig.json` for React,
  Vue and Svelte, in `orivon-env.d.ts` for Next.js. The Web3sites page's Electron example (`import { clipboard, dialog } from 'electron'`)
  type-checks in a project `init` writes, with no Electron installed; it stopped on TS2307, `Cannot find module 'electron'`. The name
  declares the `electron` module for the type check alone: no global changes, and a project that never imports `electron` builds the same
  bytes (no template's frozen CID moved). The smoke's stand-in of `orivon-sdk` answers `orivon-sdk/types/electron` as the published package
  does.
- The Permissions block `start` and `build` print is what the manifest holds: detection's rows merged with `capabilities` in `orivon.json`,
  each row at its place. A row detection found is at the line of the code that asks for it unless the file writes at its capability a value that
  is no list, or a list that names its entry; then the file's value is the manifest's and its row is printed instead, at its line of `orivon.json`
  (`net.tcp.connect *:6697 ... orivon.json:4`, `fs.quotaBytes 1073741824 ... orivon.json:6`). With `detectPermissions` false the block is the
  file's rows alone, none when it declares none, and each detected use it leaves out stays a warning at its line. The block listed what
  detection found whatever the file wrote: a connection the file's list named, and neither the file's own values nor its quota. Rows the
  page's table names that only the file writes read in words too (`net.tcp.listen.network`, `net.udp.bind.network`, `fs.quotaBytes`,
  `devices.hid`).
- `orivon-sdk start`, `dev` and the watches of the static and Electron adapters hear a file saved by rename (a new file moved over it, as
  `sed -i` and editors that save safely do) and every edit after it, on every Node the SDK runs on. One module keeps them all
  (`src/watch-tree.ts`): on Linux one watch of each folder of the project, which the system tells of each entry made, written, moved or
  removed; elsewhere Node's recursive watch. Node's recursive watch on Linux heard such a file once and nothing more of it on 22.18 and
  24.11 (24.22 hears it), so `start` missed the edit after a `sed -i`, and with it a permission that edit added.
- `init` in an Electron app whose page it cannot find says, on the `page` row, what the key takes and where its path starts: the path of the
  HTML file main's window loads, where `electron.build` writes it, from the folder that holds `orivon.json`. It still writes `orivon.json`
  with the keys it found and ends with 1.
- `init` in an Electron app whose main loads an address of a scheme it serves itself (`protocol.handle('app', ...)`, then
  `loadURL('app://...')`) takes no page main loads as a file (a placeholder shown while it starts, or a page of development): the `page` row
  says the page is served over the app's own scheme and is written by hand, and names the file the handler's code writes out where it writes
  one (`build/client-build/index.html`, or the `index.html` of a folder it names). A page a bundler config writes is still taken.
- `init` in an Electron app reads the command line: `--framework` and `--lang` are refused by name as in any folder that holds a project, and
  `--build`, `--output`, `--dev` and `--dev-url` with a usage error that says the `electron` block is read from the app's own files, where
  they were ignored without a word. `--yes` is taken; `--dry-run` goes with `--desktop`, as everywhere. `start --no-run` in an Electron app
  says the app is started from its `electron` block, where it said "through its framework".
- `electron.main`, `preload` and a file of `processes` may name a file the app's own build (`electron.build`) writes, as `page` does: in a
  folder where that build has never run, `build` and `start` run it first and bundle the part where it wrote it. A part still missing once
  the build has run stops them by name, as before; an app with no build of its own is told before anything runs. `start` with a dev server
  of the page (`electron.start`) runs the build once, before anything else, only when a part is missing, and says what it reads from the
  project once it has. `init` says, where `package.json`'s `main` is not there and no config names its source, that the key takes the
  source or that file with the command that writes it as `electron.build`.
- An Electron app that lists files (`electron.files`) declares `fs`, the permission its start waits for. The script that starts the main process
  writes those files into the Web3site's private folder first and holds the page until the Web3site may keep files there, so such an app whose code
  asked for no file was built into a site that never started. Detection gives it the `fs` row and capability whatever its code asks for: at the line
  of its own code that asks for it where there is one, and at the `electron` block of `orivon.json` where none does. With `detectPermissions` off and
  no `fs` in `capabilities`, `build` and `start` stop with a problem that says what to add, where they used to warn and write the manifest.
- The start of an Electron app waits for the Web3site's private folder only when the app needs it before its main file runs: when the build packed files
  for it (`electron.files`), or its manifest declares `fs`. An app that lists no files and declares no `fs` starts as soon as the page has its process,
  so it asks the person for no folder, and its own code that uses files is a row of its own, `fs`, as it is in any Web3site. Before, the boot held every
  Electron app for `fs`, and detection declared `fs` for every one, so a Web3site made by `init --desktop` declared `fs` where its first example declared
  only its server and its third nothing. Detection follows: where the capabilities leave out an `fs` that an app's code uses, `build` and `start`
  warn as for any permission, and stop only for an app that lists files. The desktop shell writes no file-system call of its own, so a new
  `init --desktop` project's manifest and Permissions block hold what its examples declare. `docs/site-desktop.md` says so.
- An Electron app with a build of its own (`electron.build`) is read for what it needs once that build has run: under `build`, and under
  `start` once the app is made for the first time. The Permissions block, the support report and the manifest's capabilities then come from
  the scripts of the pages and the main process as that build wrote them, so a `build` in a folder where the app's own build has never run
  prints the blocks and writes the site that the next `build` does (it declared only what the files there before the build showed). The two
  blocks are printed after the app's own build; with `--no-run`, and for an app with no build of its own, they are printed first.
- An ES module the SDK's own bundler writes that holds the SQLite engine waits for the engine before the code it was made from runs: the entry
  is bundled behind a module that imports the shim's `sqlite/ready` first and passes on what the entry exports (a CommonJS file's
  `module.exports` as the default, an ES module's names and its default). So the first statement of an Electron app's process, or of a page's
  module script, may open a database, in a CommonJS file the app's own build wrote as in an ES module, and in a process another one loads by its
  path (`own-bundler-engine.test.ts`, `electron-process-engine.test.ts`).
- Detection reads the pages of an Electron app on the side the SDK bundles them for, Node's: a page in the folder of the app's pages, and every
  file it loads, find a package by Node's fields and conditions, and a package's `browser` field swaps nothing there, so a socket a package opens
  only under Node is a permission row (`net.tcp.connect`, and `net.udp.bind.local` with the port it binds). A site's page, and the source of a
  framework's page in a project that is a desktop app as well, are still read as a browser build takes them (`detect-electron.test.ts`).
- A script of a page is bundled again only when it loads a Node module or `electron`, or calls `require()`: one whose only uses are the page's
  own functions (`fetch`, `navigator`, `orivon`) is left as the site's build wrote it, with the files it loads as it runs. In an Electron app a
  script a bundle replaced is not shipped beside the bundle either, where no page names it and no page, style sheet or script of the site
  writes its path (`static-build.test.ts`, `electron-desktop-files.test.ts`).
- Detection reads a `let` or a `var` that no code of its file assigns again as the value its declaration gives it, as it reads a `const`: a
  bundler writes a module's constant as a `var`, so an address a built script keeps in one and gives to `fetch` is a permission row. In a
  component, whose template may bind a name its code never assigns, only a `const` is read so (`detect-scan.test.ts`, `detect-page.test.ts`).
- The site of an Electron app no longer carries the code of its desktop side as plain files: what `electron.main`, `preload` and `processes`
  name, the project's own files they import (as detection's crawl reads them) and the file the `main` of `package.json` names are left out of
  the folder of its pages under `build` and `start`, unless a page names one, a script the site ships imports one, or a page, style sheet or
  script of the site writes its path. Each already reaches the tab as a bundle of `orivon-electron/`. A page `electron.page` lists is always
  kept, and so is a file of `electron.files`, which a page may fetch by an address it puts together as it runs.
- A held page of an Electron app holds the link that fetches each held script's file as well, as `<link rel="orivon/held"
  data-orivon-rel="preload|modulepreload" ...>`, when the shim's boot reads `data-orivon-rel`: such a boot puts each link back once its gate has
  passed, so a page that waits for the person's answer fetches nothing it does not use, and the browser has no unused preload to warn about. With
  a boot that does not, the links are written as before (`fetchLinksFor`, `electron/page-hold.ts`).
- The template `component-rust` carries the synced world (`wit/orivon-integration.wit`): `integration` now imports `answer` (`prove`,
  `unavailable`), a call's context carries `proof`, `partition` and `site-id`, `uses` has `call-with`, and two worlds add `forgetting` and
  `clearing`. Its site's bundle hash is unchanged.
- The test host of `@orivon/integration` gives the page every member of the synced host contract: `condition` (its reports, kept under
  the browser's rules and read as `conditions`), `refusal`, `limit`, `unavailable` and `unsent` (the error the asker is answered with, and
  its words as `<name>: <words>`), `onForget` (run by the new `forget()`), `secrets` (sealed under a key of the host alone, granted when the
  entry declares `capabilities.secrets`) and, when given, `router`; and the context gives `prove` (read as `proofs`) and, when given,
  `proof`, `row`, `partition` and `siteId`.
- `docs/types-and-codes.md` lists the seven official codes the synced Orivon adds (`NAMES_OWNER_0_1`, `SEPOLIA_NET_0_1`, `HOODI_NET_0_1`,
  `SWARM_0_4`, `PINNING_0_1`, `LINK_PAYMENT_0_1`, `CRYPTO_RULES_0_2`) and that a `link-scheme` that `opens` `payment` serves its own code, and the
  pages that print a line naming the Orivon (`site-checking.md`, `site-routing.md`, `cli-site.md`) name the synced one.
- `orivon.json` takes the manifest's new root member `otherDomains` as a manifest key, and a listing names the grant a site asks for in
  `capabilities.net.tcp.router` (opening a port on the person's router) as `tcp.router`, the kind the synced contracts give it.
- A search `url` is held to the synced Orivon's own rule for it (`searchUrlRejection`, `rules/search.ts`) instead of the https rule: `https`
  or a scheme of a protocol's grammar that the browser does not keep, the query `%s` exactly once and never in the host, no user name or
  password, a host, at most 2048 characters, each reason in the browser's words. `check` also refuses a search `keyword` that is not 1 to 20
  letters, digits, `.`, `_` or `-`, which the browser skips. The sync records the length, the scheme grammar and the keyword grammar in
  `searchUrlRule`; against an Orivon synced before them a `url` is an https address with `%s` once, as before.
- `check` reads an integration's own `capabilities`, which the synced Orivon gives every type: the member is held to the keys a site's
  `capabilities` may hold, an `account` or a `crypto` that declares `net`, `fetch` or `web` is refused, an `account` that asks for the
  microphone or the screen is refused, and a `library` that declares `uses`, `capabilities` or `background` is refused, each in the browser's
  words (`entryCapabilitiesRule`, read from the sync's new `integrationCapabilitiesRule`). An Account's own `hid` and `camera` are no longer
  members: it asks for `devices.hid` and `media.camera` there. `docs/types-and-codes.md` and `docs/manifest.md` name the members each type
  now has (`tunnelOnly`, `gateways`, `loadRows`, `keyword`, `mode`, `opens`, `identity`, `readsEndpoints`), which `check` holds to the
  contracts' shapes.
- `listProject`, the names in a project folder and in each folder of it, is defined once, in `src/project-files.ts`, and `init` and the detection of permissions import it from there. The detection of permissions
  reads `framework` as `start` and `build` do (`frameworkOf`): the name `orivon.json` gives, else the one the folder shows, and a folder of pages only when the project has an `orivon.json` and a page at its
  root. A folder with no `orivon.json` is no longer read as pages by `detect`, and a project whose `orivon.json` names no framework reads the pages of a folder only when `site` names it.
- `build` through the Vite adapter is a production build whatever `NODE_ENV` the shell has. Vite reads the variable before its own mode, so a shell or a test runner that sets `test` got a
  development bundle: React's, with its warnings, and not the site a production build gives. The adapter sets `production` for the build and puts the variable back as it was. `start` is not changed. `scripts/smoke-web3site.ts` no longer clears `NODE_ENV` for its commands, so the template smoke run under vitest proves it, and no longer names a build of its own
  when `build` takes the framework alone from `orivon.json`; the frozen CID of both React templates is unchanged.
- `orivon-sdk init` in a project of a framework the SDK builds itself, a Vite project and React, Vue and Svelte on it, writes `{"framework": ...}` and no `build` or `start`: `start` and `build`
  run that project through its own Vite, and a written `build` made it a project built by its commands, whose Node imports get no shim. A framework built by its commands (Next.js, Nuxt,
  SvelteKit, Astro, Angular and the rest) keeps its `build` and `start`, and so does a project given `--build`, `--output`, `--dev` or `--dev-url`. It still adds the out folder and `.orivon/` to
  the `.gitignore` it finds. A Vite project's own `build` script (the React template's `tsc -b && vite build`) is no longer what `build` runs, so its type check is the developer's to run.
  `docs/site-getting-started.md`, the skill's first-run page, `docs/site-frameworks.md`, `docs/templates.md` and `docs/cli-site.md` say so.
- The page on what Orivon runs in a page of a site lists the warning for a script whose tag writes `async`, `defer`, `integrity` or `nonce` more than once, and says what `check` gives on a
  page `build` cannot fit. `docs/site-policy.md` was at 12,284 of the 12,288 bytes a page may have, so the row waited in the list of warnings the page's test leaves out; its section "What
  no tool says" moves whole, word for word, to `docs/site-dev.md` (6,259 bytes before), the page that already says what `dev` does not protect, where it is the last section, and the policy
  page keeps its heading and one sentence that links it (11,213 bytes). The page's paragraph of the moved handler links the section there, and the dev page's opening sentence and its
  footer say that it holds the section and link the policy. The row is the last one of what `build` leaves: a script whose tag repeats the attribute stays in its page as written, since a
  browser keeps the first copy and the next would then be the one it reads, in the words `pageRepeatedScriptAttributes` prints and with what to do; it was opened in the three engines with
  `defer` written twice and with `integrity` written twice, and not with `async` or `nonce`, and in no development build of Orivon, which the row says. A sentence under the `<base>` bullet
  says that on a page whose `<base href>` leaves the site `check` gives a problem ("will not run in Orivon") for each inline script and each `on...=` attribute, an attribute written more
  than once, one on a later tag and a script that repeats an attribute included, where on a page `build` fits it says those three as warnings. `skills/orivon-web3site/traps.md` (10,141
  bytes) gains the row beside the one for an attribute written more than once, and the sentence of `SKILL.md` that says where what no tool sees is listed names the dev page. The tests read
  the section, and the links to it, where it is now, and hold the row, the sentence, the section's place and the dev page's opening. No command prints anything else than before.
- Two sentences of the entry on a marker's change are corrected, and what its list of what is not closed lacked is said. A function a script sets after the change stays for a change
  made to an element in the page, not for one made while the element was out of the page or in a shadow tree; and the function the morphing script sets after the morph is replaced when
  that script ends for a marker whose rows the document holds, and when the file is handed over for one it does not. The list gains a function set after a change no record names
  (replaced, or taken off, when the element is put back or an event passes it) and what an element held at a change being compared by value (a function set and taken off, or taken off
  and set again, reads as untouched), and its item on the same code with the file late says it was opened (`/samecodelate/`, `A.` as written and `AA.` built, in the three engines).
  `docs/site-folder-pages.md` says the same in its paragraph of what is not closed, with what to do (set such a function once the element is back in the page, or with `addEventListener`)
  and the words `onclick = null` that the policy page's "`onclick = null` stays" is read against; the early file is not changed, and the tests hold each case in the stand.
- A script whose tag writes `async`, `defer`, `integrity` or `nonce` more than once is left in its page and said, `check` gives a problem for an `on...=` attribute written more than once
  or on a later tag on a page `build` cannot fit, and the Kelvin sign is no `k`. A browser keeps the first copy of an attribute a tag writes more than once and drops the rest. `build`
  took `async`, `defer`, `integrity` and `nonce` off the tag of an inline script it moved (`async` and `defer` off a classic script only) by the place of the first copy and left the
  text of the second, which the moved tag then read: `<script defer defer>code</script>` became `<script src="..." defer>`, which runs after the page is read where as written it ran in
  place (`/deferdup/` read `L.` as written and `I.` built, in Chromium, Firefox and WebKit), and a script with `integrity` written twice never ran, since the second hash is checked
  against the file (`/integritydup/` read `S.` as written and `.` built, the three alike). No tool said so. Now such a script stays in its tag as written, with no file made and no hint
  of a move, and `fitPage`, so `build` and `dev`, gives one warning for it (`pageRepeatedScriptAttributes`) with its line and its attributes: that a browser keeps the first copy and drops
  the rest, that the script was not moved because the next copy would then be the one a browser reads, that it will not run in Orivon, and to remove the other copies, after which
  `build` moves it. Only a script `build` would have moved is reached: a script with a `src`, with no code, never closed, of a type that is not JavaScript, or on a page `fitPage` cannot
  fit is as before, and so is a module script with `async` or `defer` written twice, since the move takes neither off a module; a classic script is left for any of the four and a module
  script for `integrity` or `nonce`. For a built site: a page with such a script builds to another text, the script standing where it was written and no file made for it, so its `Bundle`
  line moves at the next `build`, and the script that ran late (`/deferdup/`) no longer runs under the policy, as the warning says; every other page reads byte for byte as before, and no
  template of `init` holds such an attribute. `check` says the same warning, in place of the problem of an inline script, for a page `build` can fit, in a folder with no build and in
  one a build wrote. The list of the four attributes is `takenOffScript` in `page-script.ts`, which the move and the reader both read, and the reader (`page-read.ts`) notes the repeated
  names of a `<script>` of HTML in `PageElement.scriptAgain` from the same `duplicate-attribute` offsets, matched in any ASCII case; `repeatedHandlers` answers `on...=` names only, as
  before. `check` left out of its problems every `on...=` name that `fitPage` says in a warning, a later tag's and a repeated one, and `fitPage` says them for a page it can fit only: a page
  whose `<base href>` leaves the site is left as written, and on it nobody said a repeated or later-tag attribute, where every other handler of the page is a problem. Now `check` leaves
  them out only for a page `fitPage` can fit, which its result says (`asWritten`), so a page it cannot fit has a problem for each. The reader lowers the letters A to Z only where it reads
  a name from the page's text, as the parser does: `toLowerCase` maps the Kelvin sign (U+212A) to `k`, so `onclicK` written twice, an attribute that is no event, was read as a repeated
  `onclick` and the page's real `onclick` was not moved; now it is, and nothing is said of a repeat. Opened in Chromium, Firefox and WebKit, three rounds each, `/deferdup/`, `/integritydup/`
  and `/quotename/` fitted by this entry read `.` in the three in every round: the first two keep their script in the page, which no file replaces and the policy refuses, as the warning
  says (as written they read `L.` and `S.`, and fitted before, `I.` and `.`), and `/quotename/` reads what it read (`A.` as written). Not closed: a quote inside an attribute's name (`x"onclick` written twice beside an `onclick`) is read as a repeated `onclick`,
  so the real one is left in its tag and said as written more than once (`/quotename/`: `A.` as written, `.` built); `onorivon` written twice by hand keeps the first copy a browser reads,
  so the handlers of that element are set for no element; `build` does not take the dropped copies out and move the first.

- The page on pages in folders says what a library that swaps or morphs pages does to a moved handler, and the page on what Orivon runs in a page of a site lists the warning for an
  `on...=` attribute written more than once. `docs/site-policy.md` was at the size a page may have (12,267 of the 12,288 bytes), so the last two steps could not say in it what they
  built; the matter moves into `docs/site-folder-pages.md`, which has room. It gains a section, `## A library that swaps or morphs pages`, before what was not measured: the row the
  policy page had for another page's markup (its handler runs where the page holds the very same row, another page's row runs nothing unless that page's early file was loaded) moved
  into it; what an element a library morphs does for each event, and when the change takes effect; the next page's early file loading after the morph, or never; the function the
  morphing script sets after the morph, which the attribute replaces when that script ends, and a callback that runs once the script has ended, which keeps it; a body swapped in and a
  body morphed; and what is not closed, as the entries on a marker's change and on the early file following an element's marker below say it. The page's title and opening sentence say
  so, a sentence of its second paragraph says the section was measured otherwise (in the three engines, on pages whose script changes an element's attributes as a morph does), and a
  line of what was not measured says no library and no Orivon was run for it. `docs/site-policy.md` (12,284 of the 12,288 bytes): its row of another page's markup keeps its first
  column, says the handler runs where the page holds the very same row and links the section, and a new row says an `on...=` attribute written more than once for one element, in the
  words `pageRepeatedHandlers` prints (the test had left that warning out with a reason and now quotes it). The tests moved with the sentences, and the page's test asks the stand for
  markup of another page put in this one, an event fired in the morphing script, a function set after the morph and one set in a callback, and a body swapped in or morphed. No
  command prints anything else than before.
- The skill's page of traps is two pages, and the three traps of the last steps have their rows. `skills/orivon-web3site/traps.md` was at the 12,288 bytes a page may have, so an
  agent that followed the skill was not told of an `on...=` attribute written more than once for one element, of one written on a later `<body>` or `<html>` tag, or of a library
  that morphs a page. The section "Addresses and routes" is now `skills/orivon-web3site/traps-addresses.md`, its eight rows as they were; `traps.md` keeps "Scripts and pages" and
  "The build, the visitor page and the dev server" (6 and 17 rows before, 9 and 17 now) and says in its opening where the traps of addresses are. `SKILL.md` leads the rule on
  addresses to the new page and has a row for it in "Read next", the skill's README lists it, `first-run.md` leads to it for an address that begins with `/`, and
  `scripts/pages.test.ts` lists the folder's pages. The three new rows are in "Scripts and pages". The two on an `on...=` attribute quote `pageRepeatedHandlers` and
  `pageLateHandlers` as `build` prints them, and a test builds a page of each kind and finds the printed warning and the page `build` wrote as the rows say. The row on a morph is held
  by the early file's own test stand: a kept element takes the next page's handlers once that page's early file is loaded, and the old ones are taken off with none set while it is
  not; a function the morphing script sets after the morph is replaced, and one a later script sets stays. Words only: no command prints a line differently.
- The early file applies a marker's change wherever it meets it, in the order it was made, and against what the element held. A library that morphs a page gives an element the
  next page's `onorivon` marker; the file applied that change where its observer was told of it and nowhere else, so three sequences at the edges ran a handler of the previous
  page, or none of the new page's, with no word from a tool, the same in Chromium, Firefox and WebKit (three rounds each). Read as written, fitted before this entry and now: an
  element whose handler took itself off, moved and given the next page's marker in one script (`/movemorph/`), `A.`, `AA.` and `A.`; an element given the next page's marker
  while it is out of the page and then put back (`/detached/`), `B.`, `AD.` and `B.`, and one given it inside an open shadow tree (`/shadowmorph/`), `AB.`, `AA.` and `AB.`; an
  element whose handler a script set, given a marker whose file has not loaded yet, once that file is handed over (`/notclosedel/`, and `/notclosedwin/` for the window of the
  body), `B.`, `R.` and `B.`. The changes the records hold are applied before the elements they name as added are set, so a moved element is as its attributes leave it. The
  file remembers the marker each element was last set for (the file now makes three `WeakMap`s: what it set, the marker it set for, and what an element held at a change),
  and an element found carrying another marker, as one put back in the page and one an event passes inside a shadow tree is, has the change applied then, in time for that very
  event. The first change the observer is told of for an element goes from the marker the element was set for, so an element set for A, given B out of the page and given C as it
  is put back, in one script, goes from A to B to C: in the test stand an event only A names kept its handler (`CD.`) and now has it taken off (`C.`), and an event B and C name
  with other code than A's ran A's (`A.`) and now runs theirs (`X.`); A, B, A in one batch for an element in the page reads as before. A file handed over applies the records
  not yet told before it searches the document, as `readystatechange` does, so a file an inline script appended while a change waited no longer has that change applied a second
  time, which took off a function the script set between (`D.` and now `RD.` in the stand). What an element held at a change is one rule for every element and for the window:
  when a script changes the marker to one the document holds no rows for, the file keeps for that element the marker and the functions its `on...` properties hold then, after the
  old marker's rows were taken off (for the document's body the window's too; a later change of the element's marker replaces or clears it), and when a file that holds the marker
  is handed over while the element still carries it, each row is put where the property is as it was at the change (the same function, or empty then and empty now), as the
  attribute as written replaced it, and left where a script changed it since (another function, or null where a function was). A function a script sets in a script of its own after the change,
  before the file comes, stays when the change was made to an element in the page, which the observer is told of (a script of its own is any that runs once the script that made the change has ended, a promise's `then` included: `/notclosedlater/` sets it in a `then`, `R.` as written and now, in the three engines), and does not stay after a change made while the element was out of the page or in a shadow tree (Not closed, below); one the script that changes the marker sets after the change is replaced by the attribute's when the file is handed over, since the observer is told when that script ends and
  the file cannot tell the function from one set before the change (`/notclosedafter/`: `R.` as written and for the build before this entry, `B.` now, in every round that marked in the three engines). A marker changed twice before its file comes has the rows of the last. The test
  stand clears the window's handler properties at `document.open()`, as the three engines do (`/openhandler/`), and runs a file a script appended where it is appended (a sequence a browser reaches only with no policy, since a registered site's policy refuses an inline script). Not
  closed: a row that went in as a listener comes behind the page's own listeners after a change (`/formorder/`, `ALBL.` as written and `ALLB.`); a function the morphing script
  itself sets after the morph is replaced when the script ends where the document holds the marker's rows, and when the file is handed over where it does not, since the observer is told when the script ends and the file cannot tell it from one set before (`/notclosedafter/` above); `document.open()`, a write and `close()` in one script lose the rows of the
  window of the body that was written (`/openbody/`); a marker removed from an element inside a subtree that was out of the page is not met until an event passes the element: its
  property reads the old handler until then, and the handler is taken off in time for that event, so it never runs; a function a script sets after a change made while the element was out of the page, or inside a shadow tree, which no record names, is replaced where the new marker names the event and taken off where only the old marker did, when the file next meets the element (put back in the page, or an event passing it), as if the change were made then, where the page as written keeps it (`/detachedafter/`: `R.` as written, `B.` built; `/detachedoff/`, a function set for an event only the old marker names: `BQ.` as written, `B.` built; `/shadowafter/`: `AR.` as written, `AB.` built; the three engines alike, three rounds each); Firefox keeps a function a script set on the window when the
  body's attribute is removed, and the file takes it off as Chromium and WebKit do; what an element held at a change to a marker whose file has not loaded is compared by value when the file comes, so a function a script took
  off and set again between the two reads as untouched, as does one it set and took off, and the next page's code is set where the page as written keeps the function or leaves the
  property empty (`/samefnlater/`: `R.` as written, `B.` built; `/emptythen/`: `.` as written, `B.` built; the three engines alike, three rounds each); a marker changed twice before its file comes keeps a function the first marker's attribute replaced as written, when the first
  change was to a marker the document does not hold (the stand only: the second change to a marker the document holds, or the marker removed, reads `.` as written and `R.` by the file; no browser opened it); and when the file of a marker comes after the change to it, an event both markers name with the
  same code is set again where the page as written leaves it alone, since its attribute did not change: a handler that took itself off before the change comes back, and a function a
  script had set there before the change is replaced by the attribute's (`/samecodelate/`, a button whose `onclick` takes itself off, clicked, then morphed to the next page's button with the same code before that page's file loads: `A.` as written, `AA.` built, in the three engines, three rounds each). Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three: the pages above read as stated, and `/formorder/`, `/openbody/`, `/openbodylater/` and
  `/openhandler/` read what they read before (`ALLB.`, `.`, `B.`, `.`); the pages of the earlier steps (the twelve of the morph project, the moments, the observer's, the marker's,
  the fourteen of the prototype and the eleven of the proof project) read, line for line in nine calls, what they read before. The search of an element now reads two maps more:
  1,000 `<li>` added and removed one by one, 50 rounds, took 4.6, 2.4 and 3.6 times as long with an `on...=` attribute in the page as without in Chromium, Firefox and WebKit, and
  `innerHTML` set 1,000 times 2.5, 2.6 and 3.3 times (medians of three rounds in one call; the build before this entry read 3.3, 2.1 and 4.8, and 3.0, 2.1 and 6.3, in a call of its own on the same pages). For a page with one row the file is 7936 bytes where it was 7148. What is frozen
  moved: the text of the early file, so its name and the `Bundle` line of every built site with an `on...=` attribute change at the next `build`; the markers do not move, and no
  template of `init` holds such an attribute. In `docs/site-policy.md` the paragraph on the cost says 2 to 5 times where it said 4 to 5: the call it was first measured in read 4.0 to 5.0 in the three engines, and the two
  calls above read 2.1 to 4.8 for the same pages. Its row on a morph moved into `docs/site-folder-pages.md`, in the section on a library that swaps or morphs pages, which lists what stays open as not closed.
- An `on...=` attribute written more than once for one element is said and never half moved, and the warning for a later tag is given only where a later tag gave the attribute. A browser
  keeps the first of an attribute written twice for an element and drops the rest: on one tag (`<button onclick="A()" onclick="B()">`), and, for the two elements a page has only one
  of, on a second `<body>` or `<html>` tag, which gives the element only the attributes it lacks. `build` moved the first into the early file, took its text out of its tag and left the
  text of the next, so the built page read the next as the element's attribute: under Orivon's policy that attribute is refused and, with a script between two `<body>` tags, the handler
  the file had set was replaced by it (`/twobodyscript/` read `.` in Chromium, Firefox and WebKit where the page as written reads `A.`), and in a browser with no policy, which a visitor of
  the built site may use, the code that never ran as written ran (`/twobodyclick/` and `/dupattr/` read `B.` in the three, as written `A.`). No tool said so. Now the first stays in its
  tag as written, so the built page reads as the page as written does in every browser; the element's other attributes are moved as before; and `fitPage`, so `build` and `dev`, gives
  one warning for the page (`pageRepeatedHandlers`) that names each such attribute with its element and the line of the first, says that a browser keeps the first and drops the rest,
  that it was not moved because the next one would then be the one a browser reads, that the policy refuses it where it stands, and to remove the others, after which `build` moves it.
  `check` says that warning in place of the problem of a handler a build moves, in a folder with no build and, since the first still stands in its tag, in a folder a build wrote, with
  no problem for it: `check` and `build` give a page `build` can fit the same warning. A page `build` cannot fit (its `<base href>` leaves the site) is left as written, and `build` says
  none of this of it, so `check` gives a problem for each such attribute there, a later tag's included, as for every other handler of the page. A first with no code is left as it was, and so is a name that is no event. A first with code is left whatever the
  later copies hold, an empty one included, since an `onclick=""` left in a tag replaced the moved handler (`/dupempty-old/`, no policy: `.` in the three, where `/dupempty/` reads `A.`).
  The text of the dropped copies stays in the page, read by nothing; finding it to remove it is not done. The reader (`page-read.ts`) learns of a repeated name from the parser: for one
  tag, `duplicate-attribute` through `onParseError` with the place where the second name ends, from which it finds the element whose start tag holds the place and the event that ends
  there; for a later tag, a tree adapter that is the parser's own with `adoptAttributes` wrapped, which is offered every attribute of a later `<body>` or `<html>` tag before the
  element keeps those it lacks, and notes each name the element held already. The warning for an attribute a later tag gave (`pageLateHandlers`) is given for `<body>` and `<html>` only,
  where it is true: it was given for every attribute the reader reports with a value and no place, which includes an element the parser makes again (the second `<b>` of
  `<b onclick="A()">1<p>2</b>3</p>`, made from the first with its attributes and no tag of its own), and for that element it named a later tag that was never written and told the
  developer to move a button's handler onto `<body>`, where both copies run (`/misnest/` reads `2A.` in the three, as written and built). Such an element now gets nothing said and its
  handlers by the marker the browser copies from the first. A page with none of these attributes reads byte for byte as before. Opened in Chromium, Firefox and WebKit, three rounds
  each, the same in all three: the pages as written read `A.` for `/twobody/`, `/twobodyscript/`, `/twobodyclick/` and `/dupattr/`, `2A.` for `/misnest/` and `AB.` for `/twoother/` (a
  first `<body onload>`, a later `<body onresize>`, the window's resize fired by a script); fitted by this entry, under the policy, the first four read `.` (the first stays in its tag
  and the policy refuses it, as the warning says), `/misnest/` `2A.` and `/twoother/` `A.` (`onload` moved and run, `onresize` said and refused where it stands); and the same fitted pages
  opened with no policy read exactly what the pages as written read. `docs/site-policy.md` lists the warning in a row of what `build` leaves, and
  `skills/orivon-web3site/traps.md` in a row of its section "Scripts and pages".
- The early file of a page holds one comment, its first line, and none of the SDK's own. `build` writes one early file for each page that has `on...=` attributes, a site
  publishes it and keeps it pinned, and every one carried the same 51 comment lines, about half of its bytes: they are for whoever maintains the SDK. They now stand in
  `packages/sdk/src/bundle/page-early.ts` as comments of the source, each above the part it explains, and the text the file is made from holds none. The statements are those of
  before, in the same order and with the same indentation, with nothing minified or renamed; the rows are the site's own code, put in as they were written and never read for
  comments, so a `//` inside a string of a row and a comment line of a row stay. For a page with one row the file is 7119 bytes where it was 14564. What is frozen moved: the
  text of the early file, so its name (`<page>.early.<12 hex>.js`) and the `Bundle` line of every built site that has an `on...=` attribute change at the next `build`; the markers
  do not move, and no template of `init` holds such an attribute, so no frozen CID of a template moved.
- The page on what Orivon runs in a page of a site says what the early file does now, the page on publishing holds the service worker, and the hint of the early file says one thing more.
  `docs/site-policy.md`: the file runs ahead of the page's own scripts (the visitor page's two run ahead of it), where it said the first script of the page to run; the three engines
  answered alike unless a row says; the row of another page's markup named a morph (an element a library morphs loses its own handlers and takes the next page's the same way), a sentence that is in `docs/site-folder-pages.md` now, as the entry above on a library that swaps or morphs pages says; the
  row of HTML the site did not write says the policy does not refuse `onorivon`, so such HTML goes through a sanitizer; a paragraph says what the observer that stays costs (1,000
  elements added and removed one by one took 2 to 5 times as long in the three engines, on a loaded server) and that a page that sets its handlers with `addEventListener` and
  writes no `on...=` attribute has no early file; and a row says the warning of an `on...=` attribute of a second `<body>` or `<html>` tag, or of a `<body>` tag behind content
  that had opened the body, which `build`, `dev` and `check` say with no line and which no page named before. The section on a service worker, with its two lines of what was
  not measured, moved to `docs/site-publishing.md` as `## A service worker` after `## An update`, and the policy page links it from What runs; with it the policy page stays under its
  size limit. The hint of the early file (`pageEarlyMoved`) has one more clause: an `onorivon` attribute in HTML a script puts in the page runs this page's handler of that value, so
  HTML the site did not write goes through a sanitizer first; the frozen words moved with it, and a test holds the clause against the page's own sentence. The tests of the service
  worker moved to those of the publishing page, the row of the later tag is held against the warning's words, `fitPage` and `check`, and the header of the stay test of the early
  file says an engine agrees with the stand on `document.open()`. The skill's traps page has a row for a morph and one for a later `<body>` tag. No other
  word a command prints changed.
- The early file follows an element's marker when a script changes it, and settles ahead of every listener of the page. A library that morphs a page (idiomorph, morphdom, Turbo's
  morph, htmx's, Alpine's) keeps an element in place and gives it the next page's attributes; the page as written runs the new `onclick` at once and nothing for one that was
  removed, but a fitted page holds the handlers as one marker, `onorivon`, which the file's observer was not told of, so the old handler kept running. Now the observer also
  watches the marker (`attributes`, `attributeFilter` of that one attribute, `attributeOldValue`, so the page's other attribute changes make no record), and each change of an
  element in the page is applied as the attributes as written would leave it, event by event: an event only the old marker names has its handler taken off, whatever holds it, a
  function a script set there included; an event only the new marker names, or both name with other code, has the new code as its handler, whatever held the property; an event
  both name with the same code is left as it is, so a handler that took itself off, or that a script replaced, stays so. A marker the document holds no rows for names no
  event. On `document.body` the rows of the window follow the same rule on the window. Changes made one after another in one script (A, B, then A again) are each applied; an
  event that is fired in the script that morphs sees the change, since the file takes the records not yet told before it looks at the rows of the event; and a row that went in as
  a listener is taken off with that listener. An element that is added to the page keeps its rule (a function a script set first is left alone), and so does a body that enters
  the page after it was read (no row of the window): only a change of the marker of an element in the document follows the rule. The file's `readystatechange` and
  `DOMContentLoaded` listeners are now on the window in the capture phase, where a browser runs them ahead of every listener of the document in either phase, so a
  `readystatechange` listener the page adds for the capture phase no longer reads `null` first (`/capturersc/` read `NLH.` in Firefox and WebKit and now reads `fHL.`), and
  `readystatechange` applies the changes of a marker it holds before it searches the document. Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three:
  the review's pages, which as written read `/morph/` `B.`, `/morphoff/` `.`, `/morphimg/` `AB.` and `/morphnew/` `B.`, read `A.`, `A.`, `AA.` and `B.` fitted by the build
  before this entry and now read what they read as written; `/morphbody/` (the live body takes the next page's `onhashchange` in place) read `A.` and now reads `.`: a morph to a
  page whose early file is never loaded takes the old handlers off and sets none, since a marker the document holds no rows for names no event, where as written it reads `B.`;
  the same page with the next page's head merged first and awaited, as a library that merges the head does (the next page's early file is loaded), reads `B.`, and so does the
  page that appends the next page's head scripts, morphs the body in the same script and changes the hash after those scripts have loaded (`/morphbodylate/`, as written `B.`
  too). The file keeps what an element held when a script changed its marker to one the document holds no rows for (the entry above on a marker's change wherever the file meets it says what it keeps and puts), and
  a file that does not hold that marker sets nothing and leaves the element as the change left it. Five pages written for the step read what they read as written: a
  handler that took itself off and one a script replaced stay so while an event the next element lacks is taken off (`ADR.`), a function a script set and then an attribute that
  changed (`B.`), A then B then A in one script (`AA.`), the morph and the click in one script (`B.`), and a capture listener of the page on the window (`fHL.`). The pages of
  the earlier steps (the moments of the early file, the observer's and the marker's pages, the fourteen pages of the prototype, the eleven of the proof project) read what they
  read before. The file's observer of the marker costs a page the changes of its other attributes little: setting `className` on 1,000 elements 50 times took 1.03 to 1.41 times as
  long with an `on...=` attribute in the page as without in Chromium, 1.09 to 1.18 in Firefox and 1.15 to 1.18 in WebKit (the median of 5 and of 9 runs of that page in two
  calls on a server where the same page with no handler varies by about a quarter from call to call), against 0.66 to 1.06 for the build before this entry. Not closed: an element whose marker the document holds no rows for keeps nothing of
  its old rows and gets none of the new ones until a file that holds them is handed over; when that file comes after the change, a function a script had set on the element or
  on the window before the change is replaced by the attribute's handler, as the page as written replaces it at the change, and one set since stays (that entry says which); and a body that enters the page after it was read (the next page's, swapped in by a library that visits pages) gets no row of the window. What is frozen moved: the text of the early file, so the name of the file and the `Bundle` line of a built site with a
  moved `on...=` attribute change at the next `build` (no template of `init` holds such an attribute). `docs/site-folder-pages.md` says what a morph does, in its section on a library that swaps or morphs pages, and the row of another page's markup in `docs/site-policy.md` leads there.
- An `on...=` attribute that the HTML parser gave `<body>` or `<html>` from a later tag is said, never moved (the same attribute written on both tags was half moved until the entry
  above on an attribute written more than once, which says how it is held now). A browser makes one `<body>` and one `<html>`: a second
  `<body>` or `<html>` tag, or a `<body>` tag written behind content that had already opened the body (a `<p>` or an `<img>` after `</head>`), gives its attributes to the element
  it made first, and the reader reports such an attribute with its value and no place in the text. Only `<body>` and `<html>` are given attributes by a later tag; an element the parser
  makes again has no tag of its own, and the warning below was given for it too, falsely, until the entry above on an attribute written more than once. `build` took the attribute of a second `<body>` tag into the early file and left
  its text in the later tag, so in Orivon's engine the parser's merge replaced the handler the file had set with the attribute the policy refuses (Chromium ran nothing; Firefox and
  WebKit ran it, by the order in which each engine tells the file's observer of the body and merges the tag), and for a `<body>` tag written behind content it skipped the element, moved nothing and said nothing, in `build` and in `check`. Now such
  an attribute (an event `build` moves, with code) is never moved: no row, no marker for it, the early file as it would be without it. `fitPage`, so `build` and `dev`, gives one
  warning for the page (`pageLateHandlers`) that names each such attribute of `<body>` or `<html>` and its element, says the browser took it from a later tag, so it cannot be moved and the policy refuses it
  where it stands, and says to write it on the page's first `<body>` tag, or `<html>` tag, ahead of any content; `check` says that warning in place of the problem of a handler a
  build moves, for a page `build` can fit. The other attributes of the element, those with a place, are moved as before, and a page with no such attribute reads byte for byte as before: no `Bundle` line, no
  frozen CID of a template and no early file moved. The later tag is not found in the source to move the attribute there: the parser gives it no place, and a scan for `<body` meets
  comments, scripts and strings. Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three: a page with `<body>` and then `<body onload>` (`/secondbody/`), the
  same with a script between the tags (`/secondbodyscript/`) and a page with a `<p>` ahead of its only `<body onload>` tag (`/bodyimplied/`) read `.` (nothing ran, and the tools
  said so), where `/secondbody/` read `.` in Chromium and `B.` in Firefox and WebKit and the other two `.` in the three, fitted before this entry; a page with `<body onload>` ahead
  of any content (`/bodyonly/`) reads `B.` in the three, as before. `skills/orivon-web3site/traps.md` lists it in a row of its section "Scripts and pages", and `docs/site-policy.md`
  lists it in a row of what `build` leaves.
- The early file's observer stays for the life of the document, every early file the document loads hands its rows to it, and the file's tag is the first of the page's own scripts to
  run (with the default visitor page its two scripts run ahead of it, and neither adds an observer or a `readystatechange` listener ahead of the file). The observer was told of the page while it was read, stopped at `DOMContentLoaded`, and after that a copy had its handler only when its first event passed; and the tag
  stood behind the page's own scripts in the head, so an observer of the page made in one of them was told before the file's (observers are told in the order they were made),
  and a `readystatechange` listener of the page ran before the file's. Now the first early file of a document makes one `MutationObserver` on the document (`childList`,
  `subtree`) and puts on the document, under `Symbol.for('orivon.on')`, the function by which a later file hands over its rows (a later version whose function takes anything
  else must use another key). Each hand-over, the first file's own included, adds the rows of the markers not yet held, adds the document's listener for each event type (the
  same listener added again does nothing, and `document.open()`, which erases a document's listeners and leaves its observers, has them put back), calls `observe` again
  and sets every row the document holds. The observer is never disconnected, and its callback looks only at what the records name, as before. At `readystatechange` and at
  `DOMContentLoaded` the file takes the records not yet told, since Firefox and WebKit fire `readystatechange` at `interactive` before they tell the observer of the last
  elements, and sets every row the document holds. A copy a script puts in the page has its handlers when that script ends. The tag stands right ahead of the first classic or
  module `<script>` of the page's own in the head (an inline script `build` moved to a file counts; an import map, speculation rules, a data block and a script in a
  `<template>` or in the body do not), or right ahead of the first element of the head that holds a handler, whichever comes first, else at the end of the head. A
  `<meta charset>`, a meta policy, a `<noscript>`, a `<template>` and the tags of the visitor page stand ahead of it when they are written ahead of the page's first head script,
  and one written behind that script has the tag ahead of it. For a `<meta charset>` written behind a head script that means the tag moves it later in the file: in the review's
  page from byte 991 to byte 1043, past the 1,024 bytes a browser scans for it. It matters only where the server sends no charset with the page, and Orivon sends
  `text/html; charset=utf-8` for a site's `.html` files. A `<base>` ahead of the first script is ahead of the tag with the file's address following it as before; a `<base>`
  behind the first script is now behind the tag, so the file is the page's own address and no longer the base's. Where a handler comes before the first script, as a `<link rel="preload" onload>` does, the tag stands ahead of it and so ahead of the
  visitor page's tags, as it did. Opened in Chromium, Firefox and WebKit, three rounds each, the same in all three, the pages of the review of the early file, which as written
  read `fHL.` (`/ins/`: `HL.`): `/rsc/` (a `readystatechange` listener of the page, for an element no script follows) read `fHL.` `NLH.` `NLH.` before this entry and now reads
  `fHL.`; `/mo/` (an observer of the page made ahead of the file) `NLH.` and now `fHL.`; `/after/` (copies of a template put in the page after it was read, the second given
  `onclick = null` by the script that put it there) `NLHH.` and now `fHLH.`; `/ins/`, `/ce/`, `/blank/` and `/defer/` read `LH.`, `NLH.`, `i.` and `ffHDM.` and read them still;
  of the pages written for the step, `/off/` (`onclick = null` in a microtask queued after the copy is in the page) read `H.` fitted before S47 and now reads `.`, `/offattr/` (the
  copy's `onorivon` attribute removed before it is put in the page) `.` and still, and `/visit2/` (a file loaded after the page was read) `NLH.` and now `fHL.`. A row of the
  window is set only on the body the document's parser made. `/winswap/` merges the next page's head, then swaps that page's `<body onhashchange="...">` in for its own
  (`adoptNode`, `replaceWith`), as a library that visits pages does, and a timer reads `window.onhashchange`: as written it reads `n.` in Chromium, `wW.` in Firefox and `n.`
  in WebKit (the attribute of a body parsed in another document sets nothing in Chromium and WebKit, and the window's handler in Firefox); fitted by `main` it read `n.` in
  the three, and with the observer that stays and no such rule `wW.` in the three, so the `onbeforeunload`, `onresize` or `onpopstate` of a visited page's body would have run
  where, as written and as `main` builds, none does. It now reads `n.` in the three. The file sets a row of the window only while `document.readyState` is `loading` (which a
  `document.write` after the load makes true again) and in the search made when the page has just been read, for a page whose last elements the observer is told of after
  `readystatechange`; a body that enters later gets the body's rows of an element and no handler of the window, and one that enters between `interactive` and
  `DOMContentLoaded` before the observer is told of it gets them at the `DOMContentLoaded` search, the one case that differs from Chromium and WebKit. The marker
  pages (`e.`, `YZe.`, `W.`), the fourteen pages of the early file's proof and the eleven pages of the proof project read what they read before. Two moments are not closed,
  since closing them would change a prototype, which the file never does: in the very script that puts a copy in the page (`cloneNode(true)`, a `<template>`'s content),
  `copy.onclick` reads `null`, a listener that script adds runs before the handler and `onclick = null` does not stay, since the handler is set when the script ends (`/ins/`
  and the second copy of `/after/`); and in a custom element's `connectedCallback` while the page is read, `this.onclick` reads `null` and a listener added there runs
  before the handler (`/ce/`). To give a copy no handler, set `onclick = null` in a microtask queued after the copy is in the page, or remove its `onorivon` attribute
  before. What is frozen moved: the text of the early file, so the `Bundle` line of a built site with a moved `on...=` attribute changes at the next `build` (the markers
  and the names do not move, and no template of `init` holds such an attribute), the words of the hint of the early file (`pageEarlyMoved`: "when that script ends" where it
  said "at its first event"), and the place of the tag in a page with a script in its head. `document.open()` is shown by the test stand, and an engine call agrees (`/opened/`: the observer kept and the capture listeners erased, in the three engines).
  `docs/site-policy.md` says that the file runs ahead of the page's own scripts, the two moments that remain with the two ways to give a copy no handler, and the body swapped in, in the row of what `build` moves, the paragraph under
  it and the rows of what no tool says; the development build of Orivon is named once, at the top of the page.
- The attribute by which a moved handler finds its element is `onorivon`, and a row of the window is set only on the document's body. `build` and `dev` left on an element
  whose `on...=` attributes they moved the marker `data-orivon-on="<16 hex>"`, and the early file set the rows of that marker on any element that carried it. A sanitizer
  removes scripts and `on...=` attributes and keeps `data-*` attributes (DOMPurify 3.5.0 with its defaults was measured), so markup the site did not write (a comment, Markdown,
  text read from a chain) that held only a page's marker ran the page's own handler code on its own element, with that element as `this`, and for a `load` or an `error` with
  no click at all; and a `<span>` that carried the body's marker put `<body onload>`'s code back on `window.onload` over a later `window.onload = f` of the page. The marker is
  now the attribute `onorivon`, with the value it had. It is named `on...`, so what removes a page's handlers from HTML removes it with them (DOMPurify 3.5.0 with its
  defaults in the three engines, `setHTML` in Chromium and Firefox; WebKit has no `setHTML`), and it is no event handler: no element has a property of that name, so no engine
  compiles it and the policy of an installed site refuses nothing. Every reader of `on...=` attributes knows it for the marker and never for code: nothing takes a row from it,
  `check` does not say it as an attribute that will not run, a frame's page reports none, no hint counts it, and a page fitted again (the dev proxy over a built page, `build`
  twice) keeps its bytes. An `onorivon` already in the source on an element that holds rows is replaced, never doubled; on an element with no row it is left as written
  and sets nothing, since no file holds its value. `data-orivon-on` is nothing any more. A row of the window (`<body onload>`, `<frameset onload>`) is set as `window.onload = f`
  only when its element is `document.body`, so an element that carries the body's marker gets the rows of an element and never a handler of the window. Opened in Chromium,
  Firefox and WebKit, three rounds each, the same in all three, three pages written for it: markup that carries the markers of the page's button and image, with no `on...=`
  attribute and no script, passed through DOMPurify and put in the page (`clean`) read `YZe.` fitted before this entry and now reads `e.`, as the page as written does; the same
  markup put in with no sanitizer (`rawin`) reads `YZe.`, as before, which `docs/site-policy.md` says in a row for HTML the site did not write that a script puts in the page,
  and the traps page of the skill in a line (a sanitizer removes the marker, so such HTML goes through one); a `<span>` with the body's marker put in the page after a script of the body set `window.onload` (`wgadget`)
  read `B.` and now reads `W.`. The eleven pages of the proof project and the fourteen pages of the early file's proof read what they read before. The text of the early file (the comment above the row of the window and its
  `target === document.body` test, and `onorivon` in place of the old name in its first line, in `getAttribute` and in the selectors) and so the `Bundle` line of a built site
  with a moved `on...=` attribute change at the next `build`; the markers do not. Also in `docs/site-policy.md`, one sentence beside the row for code that does not compile: a page's moved handlers are one
  file, so an attribute that the build's Node compiles and a visitor's engine does not parse yet (`using`, measured in WebKit) stops every moved handler of the page in that engine,
  where the attribute as written would fail alone. The `Prepared` line of `build` counted the early file of a page named
  `notes.inline.html` among the files of inline scripts, since it took any file whose path holds `.inline.`; it now counts the files that `isInlineFile` knows, the name `build` writes.
- A page's `on...=` attributes go into one file in the head, which sets each handler as its element is read and never one that belongs to another page's markup. `build` and
  `dev` wrote two files for a page, the early file (set when the first event of an element passed, and on every element when the body had been read) and a handlers file
  at the end of the body, and marked an element with a count of the page (`data-orivon-on="1"`). Now the page has the one file `<page>.early.<12 hex>.js`, by a script tag
  in the head (the Changed entry on the early file's observer says where it stands), and nothing is written into the body, so `li:first-child`,
  the first line of a `<pre>` and every other selector of the body read as written. The marker is the first 16 hexadecimal digits of the SHA-256 of the element's rows
  (each as its event, whether it is the window's, and its code, in the order of the attributes), so markup of another page of the site put into this one (an include, a
  swap of the body) gets a handler only where this page holds the very same row; before, it got whichever row of this page had the same count, a wrong handler. The file
  holds each marker's rows once, and an `onorivon` already in a page is replaced. A `MutationObserver` on the document sets the rows of an element as it is read,
  before the next script of the page runs, so a script that reads `element.onclick` finds the handler, wraps it, replaces it with `onclick = null` (which stays) and adds a
  listener that runs after it and sees its `return false`; the observer stays for the life of the document and each early file the document loads, such as the next page's
  when a library merges its head, hands its rows to it (the Changed entry on the early file's observer says how). A row of `<body>` or
  `<frameset>` for an event of the window is set as `window.onload = f` (`window['on' + event]`), so `window.onload = g` in a later script replaces `<body onload>` as the
  attribute did and `<body onload>` replaces one a script of the head set; the rows of `<html>` and `<head>` are an element's like any. The listener on the document in
  the capture phase stays for the page's life, for an element the observer never sees (one in a shadow tree); what the file set is kept by element in a `WeakMap`, and
  `Symbol.for('orivon.on')` on the document holds the function by which a later early file hands over its rows, so two early files set an element once. The attribute is
  gone from the element, which the hint and the docs say: `getAttribute` and a selector on it find none, and `removeAttribute('onclick')` takes nothing off. The cost of the
  observer is bounded by a test: it looks only at what the records of the observer name, and at everything at `readystatechange` and `DOMContentLoaded`, so the file's reads
  for one call are at most twice the elements the call added, before the page was read and after, where a file that searched the whole document at each call looks at every
  element once for each script (a page of 20 scripts of 100 elements each: at most 200 reads for each call, against more than 1,000). In Chromium, Firefox and WebKit on a
  busy shared server, medians of five rounds, a page of 3,001 elements reached `DOMContentLoaded` with the file 127 ms after the start (Chromium), 92 (Firefox) and 46 (WebKit),
  against 72, 77 and 10 for the same page with no attribute, and a page of 60,001 elements 1,310, 1,332 and 429 ms after, against 1,329, 678 and 109: the file reads each
  element the page adds once, which is between 0 and 20 microseconds an element on that server, so 3,000 elements reach `DOMContentLoaded` 10 to 60 ms later and 60,000
  elements 0 to 1.1 s later (the largest, 1,066 ms in Chromium, was measured under more load against an observer with an empty callback). The file that stopped observing
  at `DOMContentLoaded` read 1,384, 1,546 and 535 ms on the page of 60,001 elements against 1,005, 1,006 and 123 with no attribute, and 249, 95 and 45 on the other against
  69, 63 and 8: up to `DOMContentLoaded` the noise of that server does not tell that file from these. After the page was read the observer that stays costs more, since it is
  told of every element a script adds or removes, which that file was not. In Chromium, Firefox and WebKit, three rounds each, medians, on a server whose load average was 24.6
  on 12 cores (the ratios within one call are what holds, not the times), 50 rounds that each added 1,000 `<li><span>` one by one to a list and removed them one by one took 1,556,
  1,045 and 778 ms with an early file against 309, 259 and 156 ms for the same page with no `on...=` attribute (5.0, 4.0 and 5.0 times as long), and 50 rounds that each set the
  list's `innerHTML` to 1,000 `<li><span>` took 257, 484 and 340 ms against 77, 186 and 73 (3.3, 2.6 and 4.7 times): 12 to 25 ms more for each round of 1,000 elements added and
  removed, which is more than a frame. An observer with an empty callback took 506, 600 and 725 ms for the first page and 166, 283 and 222 ms for the second, so the records the
  engine makes are part of the cost, most of it in WebKit, and the file's own work is the rest, most of it in Chromium (a `querySelectorAll` for each added element that has a
  child). A page pays it for as long as it is open if it has one `on...=` attribute and also renders a virtual list, a feed, a chat, a table it sorts by moving rows or a chart
  drawn by adding and removing nodes; a page that changes little pays little. A page that redraws long lists sets its handlers with `addEventListener` and writes no `on...=`
  attribute: it then has no early file. The handlers file, its
  `orivon-body-read` event, the rule that stood the tag ahead of the outermost `<template>` and the list of places where a script cannot stand ahead of one
  (`noPlaceAhead`) are gone; so are the hint of a handler left in a template for that reason (`pageTemplateHandler`) and the hint of the handlers file
  (`pageHandlersMoved`). The hint of the early file (`pageEarlyMoved`) has new words and counts the attributes moved; `build` counts one file in its `Prepared` line
  (`into 1 file`); `check`, `preview` and `dev` take `.early.` as the page's moved file, and `index.handlers.<hash>.js` is a page's own file now. Opened in Chromium,
  Firefox and WebKit, three rounds each, the same in all three, fourteen pages that each show one of the faults, fitted by `build` before this entry and now: a listener
  added by a script (`order`) `LHn.`, now `HLp.`; a script that wraps `element.onclick` (`wrap`) `Nw.`, now `fwo.`; `onclick = null` and `removeAttribute` (`null`) `jix.`,
  now `ij.` (the `i` is the attribute the browser no longer holds, said and not fixed); `window.onload` set by a script of the body (`winload`) `WB`, now `W`, and by a script
  of the head (`winhead`) `hB`, now `B`; `li:first-child` and the body's first element (`first`) `fq`, now `FQ`; the body of another page put in place (`swap`) `X.`, now
  `A.`, and a visit that loads the next page's head first (`visit`) `X.`, now `BA.`, where the `X` is a handler of this page run on the other page's button; a copy of a
  template's content read in the script that puts it in the page (`written`) `Nk.`, now `fk.`; the five pages that read what they should (`shadow`, `scope`, `self`,
  `clone`, `root`) read it still, and the eleven pages of the proof project read what they read before. The text of the early file of a small page, the sentence of the
  hint, the markers, the counts of files and the `Prepared` line are frozen again from the code. `docs/site-policy.md`, `docs/cli-site.md`, `docs/site-checking.md` and the
  skill say it: the table of what is moved, the paragraph of the moved handler, two rows of "What no tool says" (another page's markup; `element.onclick` read in the
  script that puts markup in), and what was also opened in a development build of Orivon.
- `build`, `dev` and `check` say what the policy stops in a frame's page wherever that page is written. The policy a registered site is served under holds a frame
  whose page is written in the page that holds it, so a script with its text and an `on...=` attribute do not run in it, and nothing can move them into a file.
  Until now only the `srcdoc` of a frame was read, for a script and a handler in the frame's own page. Now a frame whose `src` is a `data:` address of an HTML page
  (percent-encoded or base64, with or without a charset; another type, or a body that does not decode, is no page and says nothing) is read as a `srcdoc` is, and each
  frame in a frame's page is read in turn, down to `FRAME_DEPTH` (8) frames; a page nested deeper is not read. A page is said for a script with its text, an `on...=`
  attribute, a script whose `src` is a `data:` address, and an `<object data>` or an `<embed src>`, which the policy refuses there as in the page. A frame with
  `sandbox` and no `allow-scripts` runs no script as written, so nothing is said for a script, a handler or a `data:` script in it or in a frame inside it (the
  `srcdoc` of such a frame was said before), and an `<object>` or an `<embed>` there is said. One warning for a frame, at the line of its `srcdoc` or `src`, says where
  the page is written, what it holds in the order a warning names them, whether some of it is in a frame inside, and what to do (write the frame's page in a file of
  the site and name it in `src`, and show the file of an object or an embed in an `<iframe>` or an `<img>`); `check` says it in the same words. The words are
  `pageFrame` in place of `pageSrcdoc`, and the three sentences that were frozen for a `srcdoc` that holds a script, a handler or both are the same bytes; five
  frozen sentences are new. Opened in Chromium, Firefox and WebKit as written, two rounds each, a `data:` frame with a script, with a handler, a `srcdoc` in a `srcdoc`,
  a `srcdoc` that holds a `data:` frame, a `data:` frame that holds a `srcdoc`, a `srcdoc` with an `<object>` of a file of the site and one with an `<embed>`, a `srcdoc`
  with a `data:` script, and a frame with `sandbox="allow-scripts"` (in a `srcdoc` and in a `data:` address) all ran what they hold; under the policy of an installed site none
  ran, and a `data:` frame whose script names a file of the site by its whole address did. A `srcdoc` or a `data:` frame with `sandbox` and no `allow-scripts` ran no script and no
  handler either way, and an `<object>` and an `<embed>` in a `sandbox` frame that shares its page's origin showed as written and were refused under the policy.
  `docs/site-policy.md` says each of this: "a frame from a `data:` address" in What runs no longer lists the script and the handlers written in its page, the row of
  frames names the places, the depth and the sandbox, and "A frame with `sandbox`" leaves What was not measured.

- An installed site answers a folder with that folder's own `index.html`, and the SDK says and does so. The sync at Orivon 7b536ff42 brings the rule in
  `src/synced/path.ts`: `/about/` answers `about/index.html` and `/about` is sent to `/about/` (302, query kept), to a page load and to any other request alike,
  after the exact file and before the entry for a page load; a folder that pins no `index.html` is a route as before, and the root moves to an entry in a folder
  with its query. No release of Orivon has the rule yet. `preview` answers through it: a move now names the file its address answers with (a folder's
  `index.html`, or the entry), which a move of a folder needs, and its line says `the folder's own index.html`, or that the address moves to the one with a
  closing slash. The table of `docs/site-routing.md` gains the rows of a folder, and the sentences that said an installed site answers a folder with the entry and
  never with `about/index.html` are rewritten where they stand: the routing line `init` prints for the rows that carry it, `check`'s warning of a page in a
  folder, `docs/cli-site.md`, `docs/site-routing.md`, `docs/site-checking.md` and the traps of the `orivon-web3site` skill. A relative prefix still blanks a page
  in a folder, and an address with no file and no folder index is still answered with the entry to a page load and 404 to a script or a `fetch`. The same sync
  carries what Orivon changed for Accounts since e45fe72ce (`camera`, a function with no deadline, `accountOperateMany`) and its new words for the `internal` error,
  which `docs/site-manifest.md` quotes for the reading of `unregistered`. The frozen values that move are the
  folder sentence of `MULTI_PAGE` and of `fwPlainRouting`.
- Two sentences and a row of the traps page no longer give an example that does not happen at the Orivon the SDK is synced to. The routing line `init` prints
  for Nuxt (`fwNuxtRouting`) and the Nuxt section of `docs/site-frameworks.md` gave "a reload of `/about` in `preview`, which answers the entry" as where Nuxt's
  router puts the first page at `/`: that holds for a second page built as a file (`about.html`), and Nuxt's default build (`about/index.html`) ends that
  reload on the about page at `/about/`; both say so now. The traps row of a history router said Orivon answers the entry and `fetch('/about')` answers 404: it says
  so for an address that names no file or built folder, and points at the new page for a folder. `docs/site-routing.md` says in a line what a framework writes and
  points at the new page for the rest. The frozen value that moves is the Nuxt routing line of `framework-rows-frozen.test.ts`.
- `npm ci` installs the repository again under every npm tried, 10.5 to 11.21 (npm 12.2 writes the same lock): `package-lock.json` held no entry for `@emnapi/core` and `@emnapi/runtime`, which
  `@rolldown/binding-wasm32-wasi` (an optional package of `rolldown`, which `vite` and so `vitest` depend on) and `@napi-rs/wasm-runtime` list, and
  stopped with `Missing: @emnapi/core@2.0.0-beta.2 from lock file`. npm 11.6.1 and 11.6.2 write a lock without what an optional package of another
  system needs and accept it; the other versions tried, 10.5 to 11.21, refuse it, and so does npm 12.2. The lock is written again by npm 11.19.1: two entries added, no version moved, and
  three `peer` flags those two npm versions had set on `@types/node`, `picomatch` and `vite` gone. `npm run check:lock`, in `npm run check` and a step of
  both workflows, fails with the line when an entry lists a dependency, an optional dependency or a peer that no entry holds, looked up as Node looks up
  `node_modules`, and says how to write the lock again. `CONTRIBUTING.md` installs with `npm ci` and says what the two npm versions do to the lock.
- `docs/site-publishing.md` and the publishing page of the `orivon-web3site` skill say which part of the way from the file to a visit was tried: a first visit
  by the address was made by hand at SDK commit bfd7dc9, no test of this repository holds it, and nothing runs it again when `pack` changes. The CAR file `pack`
  wrote was given to a test gateway on one computer, `ipfs://<CID>` was opened in a development build of Orivon (not the commit the SDK is synced to), the
  install question was answered, and each page, the bundle hash `build` printed and the CID `pack` printed were found in what Orivon recorded. They said no test
  and no measurement had opened that file. Still provisional, and said so: the file served by a pinning service or a node of your own, a name that points at the
  CID, and an update.
- `check` and `build` read the files of a page's own that decide the form of `build`'s addresses with one reading (`decidingFiles` in `bundle/page-head.ts`,
  used by `addressFormOf` and by `check`'s entry hint), so the two cannot disagree. Only what a browser loads as the page's code or style decides: the `src` of
  a classic or module script (not a data block, an import map or speculation rules, and not a classic `nomodule` script, which a browser that reads modules
  skips), a style sheet that is not `disabled`, a module preload, a preload of a script or of a style sheet, and each `@import` of an inline `<style>`; a
  preload `as="worker"` decides nothing, and an address of another host never did. A page with inline code and a root `@import` or a root worker preload got
  relative tags and lost its visitor page at a route with `check` quiet, and a page whose module runs from the root with a relative data script, import map,
  `nomodule` script or disabled sheet beside it got relative tags and a hint naming a file no browser fetches; each now has the form its own code asks for, or
  is told. The entry hint reaches every page that has an address `build` wrote relative where no `<base>` that leaves the page reaches it, so a page whose
  root `<base>` stands after its first code is told (it was not), and both entry hints read the page the manifest's `entry` names, `index.html` where it
  names none (they read `index.html` only). A `<base>` that begins with `/` and stays in the site (`/docs/`, not only `/`) now makes the relative addresses
  after it addresses from the root, as `<base href="/">` did. The hint for a page with no file of its own says it "loads" none in place of "names" none, and
  `preview`'s note for a file `build` wrote says "loads none" the same way. `preview` says that `build` wrote a file only in a project with a `build`; in any
  other the files are the developer's, and the note is the one for a page's own files. A leading backslash in an address is read as a browser reads it:
  `\app.js` begins at the root, and `\\host`, `/\host` and `\/host` name another host. `docs/visitor-page.md`, `docs/site-routing.md` and `docs/site-checking.md`
  say the scripts a page runs decide, and the older entry below is corrected where this one leaves it false. No frozen value moves.
- `check` says of an entry page and of pages in folders what Orivon does. The hint for an entry page with no file of its own said the page "loads no script or
  style sheet of its own" of one whose inline module imports `./app.js`; it says the page loads none through a tag or an `@import`, and an import of an inline
  module still decides nothing. Its example, an address of two parts that asks for `/inbox/orivon-gate/core.js`, is what happens for an entry at the root; for
  an entry in a folder (`app/index.html`) the relative addresses climb one `../` more and are found at `/inbox/42`, so the hint counts from the entry's
  folder (`reachEntryNothingTellsAt`): one folder down, an address of more than two parts, such as `/inbox/a/42`, is where they are lost. The warning "N pages
  stand in folders" no longer counts or names the entry page, which Orivon answers at the root by a move to it. A `<base href>` that begins with a control
  character other than a tab, a line end, a form feed or a space (`\v/docs/`, `\x01/`) was rooted for `build` and not for `check`, which then gave the entry hint
  with nothing lost, and a scheme with a tab inside it (`ht<tab>tps:`) was a base that leaves the site for `build` and not for `check`; both read the start of an
  address by one rule now, `addressText` in `bundle/page-head.ts`. The frozen value that moves is the entry hint of `words-frozen.test.ts`, with the row of
  `docs/site-checking.md` that lists it.
- The visitor page of `@orivon/site` (`gate/`) tells in every browser whether a load is itself a reload, or says it cannot, and a page nobody can see
  reloads nothing where it cannot tell. `reloaded()` reads the navigation entry; where the browser has none, the older `performance.navigation.type`
  (1 is a reload); where neither is there, or reading throws, the answer is "not known", and `release` reloads only when the load is known not to be a
  reload. Before, a browser with no navigation entry answered "no" for ever, so a storage that takes a write and forgets it sent a page nobody can see round
  on every load with no click, without end; now such a page reloads once at most in every browser, and where the load cannot be told from a reload the
  visitor sees a blank page, which the contract already prefers to a reload that never ends. A click of Continue where a storage takes the write and forgets
  it still goes round once per click: the memory writes the history marker only where the storage does not answer the value written, since a marker at
  every choice would put a state object on the history entry of every visitor who continues, and a router that takes a `history.state` that is not null
  for its own would lose its place. The contract says what a site that clears session storage does (the choice goes with it: the page shows again at the
  next load, and a page nobody can see stays blank at a reload) and that a Mac user agent with more than one touch point is a tablet, `docs/visitor-page.md`
  that a reload happens only where the load is known not to be one, and `packages/site/tests/README.md` why the scripts never call `window.stop()`. The gate
  files change, so the bundle hash of a built site and the smoke CID of the `site` template change.
- `build` chooses the form of the addresses it writes of its own (the visitor page's two scripts, the link to the manifest, the files its inline scripts
  and handlers move into) by what the page itself loads, as one rule that a test holds row by row (`addressFormOf` in `bundle/page-head.ts`): the
  scripts of the page's own that a browser runs decide (all from the root, the root form; relative or of both forms, the relative form); a style sheet decides only for a page with
  no script of its own; a `<base>` counts for what stands after it, so a root `<base>` before every address of the page gives the root form and one
  after its first own script does not; an address of another host, a `<base>` that does not begin with `/` and what `build` itself wrote decide nothing; and
  where nothing tells, the form is relative. It replaces the rule of the entry below that begins "`build` writes the addresses of its own into a page", by which any own file written from the root, or any root `<base>`,
  gave the root form: a page with a style sheet from the root and a relative script, or a root `<base>` after its first script, lost its visitor page
  under a gateway path. `check` hints once, on the entry page of a project with a `build`, when what `build` wrote there is relative and no file of
  the page's own tells (`<base href="/">` first in `<head>` says the site stands at the root of its address, and `build` then writes from the root),
  and reads a page's own addresses exactly: what `build` wrote is left out only where it is an address of the site itself in the form and place `build`
  writes it, so a script of another host named like the visitor page's is the page's own. `preview`'s note for a file `build` wrote names that file and
  `<base href="/">`, and `nearerFile` tries at most eight folders (`NEARER_FOLDERS`), so an address of thousands of parts costs what one of eight does.
  `docs/visitor-page.md`, `docs/site-routing.md`, `docs/site-checking.md` and the contract of `gate/` say it; the gate's text on how a site is held
  moved whole to `packages/site/tests/README.md` to make room. The browser test `deep.test.ts` serves the pages `build` writes
  (`built-entry.html`, `built-entry-relative.html`), which `packages/sdk/tests/site-browser-entry.test.ts` keeps current, in place of tags written by
  hand. No frozen value moves: the bundle hash of the project of three pages in the tests and the `site` template's smoke CID are as they were.
- The visitor page of `@orivon/site` (`gate/`) keeps the choice a visitor just made, never reloads into itself, and treats a tablet as a phone. After
  a `write`, `createMemory` answers the value that was written from the place that took it, and `write` says `true` only when a read answers it: where
  session storage is full and holds an older choice, or ignores a write, the marker in `history.state` takes the choice and a read prefers it (before,
  `write` said `true` for a marker that a read then ignored, so Continue reloaded into the same page, and a page nobody can see reloaded on every load
  with no click, for ever). A page nobody can see starts the site by one reload where the choice was kept; where nothing can keep it, or where the load
  is itself a reload (its navigation entry says `reload`), nothing reloads and the visitor sees a blank page, so a storage that takes a write and forgets
  it cannot send a page nobody can see round again, while a click of Continue there still reloads and shows the page again, once per click. An Android
  browser (not one that asks for the desktop site, which names itself a Linux computer and is taken for one) and an iPad, which names itself a Mac and has
  more than one touch point, are told what a phone is told, the download in place of Open in Orivon; a Mac with one touch point or none, and a Windows or
  Linux computer with a touch screen, stay computers. The contract and
  `docs/visitor-page.md` say what the visitor sees where the choice cannot be kept, that a hiding the browser does not report (a clip, a scale of zero,
  a size of zero, an element on top) is not seen, and that with session storage refused the choice lasts for the history entry, not the tab. The gate
  files change, so the bundle hash of a built site and the smoke CID of the `site` template change.
- `init`, `check` and the pages of a site advise addresses written from the root, which is what Orivon, a name and a subdomain gateway serve,
  and no longer print or count a setting for relative addresses as what every project does. A row of `src/frameworks.ts` says two things
  apart: `staticSite`, what makes the framework write a static site (Next.js, Nuxt, SvelteKit and React Router have one, which `init` prints
  as the line `For a static site:`), and `underPath`, what opens the site under a path such as a gateway's `/ipfs/<cid>/` as well, with what
  that costs (held by `docs/site-frameworks.md`, printed by nothing); the field `relative` and the line `For relative asset addresses` are
  gone. A row with a `build` prints one line `Addresses:`, the same for each, that points to that page; `plain` keeps its own advice. No row's
  command applies such a setting: Parcel's `build` is `parcel build <entry>` (it was `parcel build <entry> --public-url ./`), and the Nuxt
  row needs no `NUXT_APP_BASE_URL`, with which the second page of a project is not built. The routing lines say what was seen: with addresses
  from the root a history router's `/inbox/42` loads typed and reloaded, in `preview` and installed; with relative ones only a route of one
  part does; under a gateway's `/ipfs/<cid>/` no history router showed a route with either; a Nuxt reload of a second page ends on the first.
  `check` says addresses from the root once for the whole site, as a hint with the first address, its file and its line, never a warning, and
  counts no link of a page (`<a href="/about">`); in a project with a `build` it hints once at an entry page whose own scripts or style
  sheets are relative, since an address of more than one part with no file of its own does not load them (the visitor page's tags and the
  files `build` writes to hold a moved inline script or handlers are not the page's own, and do not count); and it says of `_redirects`, apart
  from the files of other hosts, that Orivon does not read it and that a gateway which serves the site at a subdomain or a name does.
  `docs/site-publishing.md` gains a part on deep links in another browser (seen with Kubo 0.43.2); the routing and frameworks pages say each
  fact once, and the part "What `dev` showed" moved from the frameworks page to the start page.
- The visitor page of `@orivon/site` (`gate/`) hands on less, and `onOpenUrl` delivers each link once. "Download Orivon" goes to
  `https://latest.orivonstack.com/#open=<value>` where the value is the name and the path of the address the visitor is on (`name.eth`,
  `ipfs://<cid>`, `ipns://<name>`, then the path), never its query or fragment, which hold keys and tokens; "Open in Orivon" keeps the whole
  address. On a path gateway, an escape of a letter, a digit or one of `-._~` in the name after `/ipfs/` or `/ipns/` (`/ipfs/bafy%61.../`)
  is read as that character, so the link and the key the choice is remembered under are those of the plain address; no other escape is read.
  The contract says that two sites on one gateway origin are kept apart as a convenience, not as a boundary, and that the functions are out of
  reach once both scripts ran. `onOpenUrl` gives a link that arrives while a listener is registered to the listeners registered then and keeps
  no copy; a link that arrives while none is registered is kept (the last sixteen) and given to the first listener added, then dropped, so
  a component that mounts again does not act on it again. The gate files and the `site` template's `index.js` change, so the bundle hash of a
  built site and the template's frozen CID change; a site built earlier keeps the page it carries.
- `build` writes the addresses of its own into a page (the visitor page's two scripts, the link to the manifest, and the files that hold a moved
  inline script or a page's handlers) in the form the page's own files take. A page whose own scripts or style sheets begin with one `/`, or that has
  a `<base href="/">`, gets `/orivon-gate/core.js`, `/orivon-gate/gate.js`, `/.well-known/orivon.json` and `/<folder>/<stem>.inline.<hash>.js`, so a
  router's entry that Orivon answers at `/inbox/42` finds them; every other page keeps the relative form, one `../` for each folder it stands in and
  `./<stem>.inline.<hash>.js` beside it. One function of `bundle/` (`addressFormOf`) decides it, `build` goes through it, and `dev` keeps the relative
  form since it answers a page at its own address. `check`, the detection of a page that already carries the tags and the link's "leads elsewhere"
  warning read both forms, and the rules that count a page's own files leave what `build` wrote out, so the hint about addresses from the root names
  the page's own first address, and the same sources built again are the same bytes (a built folder fed back to `build` with the visitor page on is
  refused, by design, since its pages already carry the tags). `preview` says once a run, after the line of the request,
  when it answers 404 for a file below a folder that the site holds nearer the root: a page answered at an address of more than one part asked for
  its relative files below that address. The gate files do not change. `docs/visitor-page.md` and the contract of `gate/` state the two forms; the
  visitor page's section "Not measured" moved whole to `packages/site/tests/README.md` to make room, and the page now says that an escaped letter
  or digit in the name of a gateway path is read as the character and that the download address never carries the query or the fragment. The
  bundle hash of the project of three pages in the tests moves from
  `3a55116fd287a752da00d048a03424c6a75c2b22678ad910ca3b85d3fe0f1580` (16 files, 67267 bytes) to
  `614c2be33b5d50fbb7e7fc375f16abad67116c11c179c74507fdc5c35ac99b8f` (16 files, 67269 bytes), because its page in a folder is written from the root
  and takes the root form for its tags and for the file that holds its moved script; no template's smoke CID moves, since none is built. A site
  built earlier keeps the form it was built with.
- `check` and `build` stay quiet about what a framework's own build always holds, so a line that is left is one the developer can act on.
  The hint about servers that scripts name lists `https://` addresses that start a string (`fetch("https://api.acme.dev/v1")`,
  `const API = "https://api.acme.dev"`) and leaves out an address in the middle of a string, the value of an `href` or `link`, and the
  addresses the runtimes of React, Vue, Svelte, Next.js, Nuxt and Angular write in their own messages (`src/framework-addresses.ts`, each with
  the build it was found in); its sentence says what it lists and that a host the site never fetches from needs nothing. `build` hints about
  `document.currentScript` only when the moved script may read what the move changed (the element's `src` and text), keeps the element in a
  variable or passes it on: SvelteKit's bootstrap, which asks for `parentElement`, gets none. `check` says an address that begins with `/` and
  that several files write (Next's icon, on every page) once, with the first three files.
- `orivon-sdk dev` takes only its own dev server, leaves none behind and fits a large page in time. Before it starts anything it looks at
  `dev.url`: when something already answers there it is a problem that names the address and says to stop it, or to use `--no-run` for a dev
  server you started yourself (a dev server started beside another program moves to the next port, and the proxy served that program under
  the project's manifest and grant); with `--no-run` the wait is as it was. On Windows the dev server's tree is ended by `taskkill` named by its
  full path under the system folder, never found through the current folder, and also whenever `orivon-sdk dev` itself ends in a way Node
  sees (an uncaught error included), as it already was on POSIX; that part is written and tested against the command line it builds, and not
  yet run on Windows. A forced kill of `orivon-sdk dev` leaves the dev server running on either system. Fitting a page costs
  time in proportion to its size: the line of an offset is found by bisection, so a page of 32,000 inline scripts takes about a third of a
  second to fit in place of four and a half, for the proxy and for `build`, and the fitted page is the same bytes.
- `orivon-sdk dev` reaches the dev server where its wait found it, and says what it is waiting for. The wait keeps the loopback address that
  accepted its connection (`127.0.0.1` or `::1` for `localhost`), and the proxy tries that address first for every new connection, for a
  page and for the hot-reload socket, then the others as before; an answer teaches the proxy an address only while it knows none (a proxy
  started with no wait), so a dev server that moves to the other family is still reached, since the address is only the one tried first. A connection to `localhost` has ten seconds to connect before the next address is tried beside it
  (Node waits 250 ms, and a 300 ms stall of the program turned a connection to `::1` that had succeeded into `ETIMEDOUT`, which the proxy
  answered with a 502), and a request that timed out before any byte of an answer came is sent once more, as a reset one is, unless it is not
  a GET, HEAD or OPTIONS without a body, or the browser left. After ten seconds without an answer `dev` says, while the command it started still runs, that it is waiting for
  that command to listen at `dev.url` and names `dev.url` only as what to change if the command serves elsewhere; with `--no-run` it says what
  it said before. `docs/site-dev.md` and the dev server row of the skill's `traps.md` say both lines.
- `orivon-sdk init` writes the project's own scripts, and says all a SvelteKit project needs. When a script of `package.json` holds the
  row's command as a command of its own (alone, or among others joined by `&&`, `||`, `;` or `|`), `build.command` and `dev.command`
  are the run of that script, `npm run build` and `npm run dev`, and the line `init` prints names the script it took. The package
  manager is the one `packageManager` names, else the one whose lock file the project holds (pnpm, yarn, bun), else npm; the script
  with the usual name wins (`build`, `generate`; `dev`, `start`, `develop`, `serve`), else the first in the file. A Vite React project
  made by `create-vite` builds with `tsc -b && vite build`, and `build` now runs that script, type check included. A project whose
  scripts lack the row's command as the row writes it (Parcel's `--public-url ./`) still gets the row's own command, `--build` and
  `--dev` still win over both, and the build command offered for a framework the table does not know goes through the same package
  manager. `dev` ends the package manager and the shell it starts along with the dev server. The SvelteKit line gives the steps in
  order, with the extensions the tool writes: install `@sveltejs/adapter-static`, change the import in `vite.config.ts`
  (`vite.config.js` in a JavaScript project, `svelte.config.js` before SvelteKit 3), put `export const prerender = true` in
  `src/routes/+layout.ts` (`+layout.js` in a JavaScript project), without which the adapter stops the build with "all routes must be
  fully prerenderable", and leave `paths.relative` at its default.
- `orivon-sdk init` tells a Next.js project to set `assetPrefix: '.'` for the production build only, as a function of the phase
  (`phase === PHASE_PRODUCTION_BUILD`, imported from `next/constants`, or `next/constants.js` in a `next.config.mjs`, where the name
  without the extension is not found; a `next.config.ts` types the phase). Written as `assetPrefix: '.'` in every phase, the line left
  the page `next dev` serves unhydrated. With Next 16.4.6, `next build` writes the same `./_next/...` addresses as before in all three
  config forms (`.ts`, `.mjs`, `.js`), and `next dev` serves the addresses and the hot-reload socket path it serves with no `assetPrefix`
  and hydrates; setting it from `process.env.NODE_ENV` does the same except in a shell that exports `NODE_ENV=production`, so the line
  does not suggest it.
- The visitor page of `@orivon/site` (`gate/`) no longer claims a hold it does not have, and no longer leaves a blank page. A tag the parser did
  not write (`async`, or inserted by another script) holds nothing: the hold counts only where the element its write makes is there, and
  a gate that cannot hold the site shows the card, as one loaded after the document was parsed now does too, in place of drawing the full page
  over a site that is running. A held page that nobody can see (a style of the visitor's own or of the site hides it or its `<html>`, or something
  took it out of the document) starts the site as Continue does, once; a browser that reads only the older option names of `checkVisibility`
  (Chromium 105 to 120, Firefox 106 to 124) sees a page at no opacity or with `visibility: hidden` too, since it is asked with the names of
  both generations. The card goes into the document after `<body>` once it has been
  read, and puts itself back up to three times when a page that renders the whole document, or a new `<html>`, takes it out; its own close
  button still closes it. The held text of the site is hidden the moment it is written, so no source shows before the page, and the links of
  the page open where they are whatever `<base target>` the site has. Open in Orivon, Try again and Download Orivon are made from the address
  the visitor is on when they are pressed; a gate file loaded twice runs once. The README of `gate/` says what a policy that allows scripts by
  nonce only, a `trusted-types` list without `orivon-gate` and a crawler that runs scripts each meet. The bundle hash of a built site moves with
  `gate.js`, and the smoke CID of the `site` template with it.
- The visitor page of `@orivon/site` (`gate/`) stands in the middle of the window, a little above its middle, in place of a column that
  started a tenth of the window's height from the top: the page grows and shrinks around that middle as its state changes, and a window shorter than the page
  starts it at the top with its padding and scrolls. A long address shown in the field after a refused copy shows its start. The words,
  the colours, the widths, the card and the chip do not change, and neither does `core.js`; the bundle hash of a built site moves with
  `gate.js` and `gate.css`.
- `loadEntry` runs the classic scripts of a page in a `node:vm` scope made for each load (`window`, `orivonIntegration`,
  `console`, the timers and `URL`), so a page whose scripts declare top-level names loads twice in one process; what
  such a script provides is answered with arrays, objects and errors of the test process, which the browser's checks read.
- `check` and the site reader decode a manifest path the way the browser does, so the percent-escaped paths `hash` writes
  (`a%20b.js`) name the files they decode to.
- `@orivon/sdk` depends on `@orivon/integration`, for the test host.
- `check:licence-files`: each package carries a `LICENSE` equal to the root licence its `license` field
  names (`LICENSE-MIT` for MIT, `LICENSE` for BUSL-1.1), listed in `files` and present in what
  `npm pack --dry-run` reports; the four packages now carry their copy.
- `check:published`, for a release and not part of `npm run check`: it fails on a `SOURCE.json` or a
  `compat.json` entry recorded with `published: false`. The sync records whether its commit is
  reachable from the public Orivon main, refuses one that is not unless `--allow-unpublished` is
  passed, and drops the table's unpublished entries when it syncs a published commit.
- `orivon-sdk init` finds the templates beside `dist/` in an installed package and the page runtime through the
  `@orivon/integration` package, so a packed `@orivon/sdk` writes a project on its own; a template's `.gitignore` is stored
  as `_gitignore` in the package, because npm leaves `.gitignore` out, and written back by `init`; the built command does
  not re-run itself with the type-stripping flag.
- `packages/contracts/index.ts` marks its reference to `globals.d.ts` as `preserve`, so the emitted declaration keeps it.
- `dev` and `hash` read the manifest again right before they write, and write only while it is the manifest they declared
  the files from: an edit saved after the folder was read (inside a watch pass, or while `hash` ran) is never written over,
  and the folder is read again with it, up to five times, after which one problem says the manifest keeps changing and
  nothing is written.
- `dev --recipe` prints a recipe Orivon's ports tool takes as it is when saved as `apps/<id>/recipe.json` beside a copy of the
  site folder at `apps/<id>/site/`: it holds `name` (the manifest's), `"site": "site"`, `"manifest": "site/.well-known/orivon.json"`
  and `entry` when that is not `index.html`. The steps say to copy the folder, never to link it (the ports tool writes into
  it), and to copy it again after an edit.
- `orivon-sdk` starts from `bin/orivon-sdk.js`, plain JavaScript: on a Node older than the package's `engines` every command,
  `doctor` included, prints `orivon-sdk needs Node 22.18.0 or newer; this is Node 20.16.0.` and exits 1, where it ended in
  `ERR_UNKNOWN_FILE_EXTENSION`. It loads `src/cli.ts` in a clone and `dist/src/cli.js` in a published package, and
  `verify:packed` runs the packed command through it.
- `listing.git` is held to what `git clone` does with no account: an `https://` repository address is accepted, an ssh address
  (`git@host:path`, `ssh://`) warns that only someone the host knows can clone it, and anything that is no repository address
  (words, a bare host, `http://`, `git://`, a local path, a password in the address) is a problem in `orivon.json`. The
  pages list every placeholder that warns, `example.org` among them.
- The proxy of `orivon-sdk dev` and the server of `preview` answer less of what another site's page can send to a port on loopback. A request that
  names `Sec-Fetch-Site: cross-site` and a `Sec-Fetch-Mode` other than `navigate` (a script, an image, a `fetch`) gets a 403 and one sentence in
  the log for each mode, from the function that already refuses a foreign `Host`. A page another site opens is still answered, whatever its
  method: by a link, a posted form, a frame, an `<object>` or an `<embed>`, so a sign-in that returns by a posted form works during `dev`; the
  same request can be sent to the dev server's own port, and `preview` answers a posted form with the 405 any method but GET and HEAD gets.
  So is a request that names no `Sec-Fetch-Site` (an old browser, a tool) and one from the page's own site, a page on another port of
  `127.0.0.1` included; a WebSocket is still judged by its `Origin` alone. `docs/site-dev.md` and `docs/cli-site.md` say what is refused, what
  is answered and these two limits. Every line the proxy logs writes a character that is not printable ASCII as its code point (`<U+001B>`),
  as `preview` does for a request. A finding about a page names it by its path as the request wrote it (escaped, never decoded, with no
  query), cut at 100 characters with their total as `preview` cuts a request, and none is printed for a page that a page of another site
  started loading (`Sec-Fetch-Site: cross-site`), whatever its path says, so such a page cannot put a line of its own on the terminal; a run
  prints the findings of its first fifty pages that the browser says are its own (`same-origin`, `none`) and of twenty pages of its own for
  every other request that is not another site's (`same-site`, no fetch metadata), then says once that it prints no more of each, so a page
  on another port of this computer cannot spend the places of the developer's own pages. A browser that leaves before the answer head is not asked for again, and no answer is piped into its closed
  response; the connections kept to the dev server are bounded (64 open, 8 idle, an idle one ended after 30 seconds). An answer whose status
  line the proxy cannot write (a reason phrase with a control character) is a 502 on every path, where it ended the command, and the log
  says so with the dev server's status, once for each status and code, where it said the dev server did not answer and then that it answered
  again; a request with `Transfer-Encoding` reaches the dev server framed, where its body was read there as the start of another request.
  `docs/site-dev.md` says what `dev` does not protect: an injection your own server reflects into a page runs with the session's grant.
- `orivon-sdk dev` prints a bounded number of lines whatever a request or a file chooses, and its proxy keeps the address its wait found. The
  hint that names the file a page's `on...` attributes were moved into shows the name as a request is shown (escaped, never decoded, cut at 100
  characters, as the finding's own page is): one request gave a line of 5,368 characters with a sentence of its own 2,400 spaces in. After
  ten different values of one kind of line (a refused host, a refused origin, a refused fetch mode, an answer the proxy cannot write) one line
  says that no more of that kind are printed, and after twenty stops of the dev server (counted apart for the developer's own requests and for
  every other request that is not another site's) one line says that no more are said, so sixty hosts or sixty origins give eleven lines. A
  request that names `Sec-Fetch-Site: cross-site` and fails on its way to the dev server prints no line and changes nothing the proxy holds of
  the dev server, and neither does its answer; the developer's own next request says it when the dev server is really down. The findings of the
  pages that the browser says are the developer's own (`same-origin`, `none`) and those of every other request that is not another site's
  (`same-site`, no fetch metadata) are counted apart, fifty pages and twenty, each with its own line when spent, and a page prints twenty
  findings at most, each line once in a run: after fifty requests from a page on another port of this computer, the developer's page is still
  named. An answer teaches the proxy an address only while it knows none, and the wait's address replaces it: a restart of the dev server,
  while another program answers the other loopback family at the same port, no longer moves every later request to that program. A lookup
  that names no address is `ENOTFOUND` in every form a caller asks in (a list of no address made Node throw outside any handler), and every
  line `dev` prints in a project with a build that carries a value of `orivon.json` (the command, the address) shows what is not printable
  ASCII as its code point (a `dev.url` with an escape sequence reached the terminal as one); the steps of a project with no build name the
  site folder as it is, since a developer copies it. `docs/site-dev.md` says that the proxy listens on `127.0.0.1` only (`localhost` works
  where it names that address, `[::1]` does not), that a frame or an `<object>` of another site's page can learn whether an address answers,
  that a page on another port of this computer is answered for everything, and what bounds each kind of line.
- `orivon-sdk dev` says a page's findings once and at most twenty of them, and what a neighbour or another site asks changes neither what the
  developer is told nor what the proxy holds for the developer's pages. A page with a hundred `javascript:` links gave a hundred lines, and
  twenty such pages gave 2,400 lines again at every pass of a page on another port of this computer, once the 2,000 lines the proxy remembered
  were spent; a page now prints twenty lines and then one that says how many more it has, a run prints 1,472 lines about pages at most, and
  none is forgotten, so none is said twice. An answer the dev server gives before it has read a posted body (a 413 for a body that is too large)
  reaches the browser as the dev server gave it, for every asker and with no line, when the proxy reads it before a write finds the connection
  closed and destroys it with the answer unread, which is every round with the dev server in the proxy's own process and not every round with
  it in a process of its own (the entry on early answers below says how often); before, it was a 502 and the pair "did not answer" and
  "answers again" at every round of the first. The body is sent one piece at a time, each after a turn of the event loop; a request with a body
  is still never sent again. The dev server's stops are said twenty times for the developer's own requests
  and, counted apart, twenty times for every other request that is not another site's, so a neighbour that spent its twenty leaves the
  developer's. The files of a page that another site's page opened are kept in a store of their own (32 files, 1 MiB): after 520 such
  navigations the early file of the developer's page was gone and the dev server's own answer took its place. The sentences of `dev` and `preview` that
  name what the servers answer to say `127.0.0.1 or localhost`, the names a browser reaches them by, since both listen on `127.0.0.1` only (the
  guards still take `[::1]` as a name); `docs/site-dev.md`, `docs/cli-site.md` and the first-run page of the skill say the same.
- `orivon-sdk dev` says only what holds of an answer the dev server gives early, and says a line about a page once in a run whichever page it is
  about. A dev server that answers a posted body before it has read it (a 413 for a body that is too large) and closes the connection has its
  answer lost when the proxy's next write finds the connection closed before the proxy read the answer: the computer holds the answer, Node has
  read none of it, and Node gives no way to read it after the write fails. With the dev server in a process of its own (the entry above had
  tested it in the specs' own process only) that was a 502 and the pair "did not answer" and "answers again" in 54 of 500 measured rounds
  of 0.3 to 32 MiB, on one computer, for several ways of closing, though the dev server had been reached and had answered. The first sixteen
  pieces of a body are now sent a millisecond apart, so the loop waits for the dev server between two writes: 5 of 760 measured rounds
  lost the answer (the specs do not hold these numbers). What the specs hold, with the dev server in a process of its own and in the specs'
  own, is what the proxy says whichever way a round ends: the answer as the dev server gave it, or, when the connection closed while the body
  of a request was being sent before the answer was read, a 502 whose words say that, with one line for each code under the cap of ten values
  that every kind of line has, and no stop of the dev server, so nothing says it answers again; a connection that breaks after the whole body
  was sent, with no answer on it, is still a stop. A line about a page is said once in a run: the text of every line printed is kept, so two pages whose paths differ only
  after the cut at 100 characters, which are shown by one name, say a line once between them (each still has its twenty, and the cap line is said
  once); each said the same text, up to twenty times each, before. `docs/site-dev.md` says both.

### Changed

- The sync reads module specifiers with the TypeScript parser, for the purity check and for the rewrite,
  which edits the specifier's own text range and resolves each path against the Orivon file's
  location: side-effect imports, `import()`, import types, `import x = require()` and `/// <reference>`
  directives are covered, and a specifier or a template literal that only looks like one is left alone.
- The Orivon version of a sync is the version of an exact `v*` tag on the commit, else none; the compat
  line reads `Orivon <version>` or `Orivon at <short sha> (no release)`.
- Synced directories are walked with no skip list, and a symbolic link in one fails `check:synced`.
- `check:no-secrets` exempts only a `<CODE>_<n>_<n>: '<64 hex>'` line in
  `packages/standards/src/official/index.ts`.
- Every guard refuses a root with no `package.json` instead of reporting ok.
- `check` leaves dot-files out of its warning about files `assets[]` does not list, as `hash` leaves them out of the bundle.
- `check:public-words` reads its list of words from `.private-words.json` at the root (ignored by
  git) or from the file `ORIVON_SDK_PRIVATE_WORDS` names, never from the tree, and fails when there
  is none; CI writes the file from the repository secret `PRIVATE_WORDS`. It reads every file git
  tracks, not only the pages; a hit in a synced copy is a warning that fails with `--strict`.
- `check:size` and `check:comments` leave to the side that writes them only the paths the manifest
  yields and the two generated files, never a path `SOURCE.json` happens to list. `check:synced`
  compares the keys of `SOURCE.json` with what the manifest yields for its commit and names a key
  that is missing or has no place there.
- The compatibility line of the READMEs is also written to `packages/standards/README.md`.
- `packages/standards` is typechecked by its own `tsconfig.json`, without `erasableSyntaxOnly`, and
  left out of the root one: two files copied from Orivon declare constructor parameter properties.
  `packages/integration` is checked the same way, since its test host imports `@orivon/standards`.
  The standards sources and generated files are checked with no Node types (`types: []`), their
  tests by `packages/standards/tsconfig.tests.json` with them, and the root `typecheck` runs both.
- CI runs the typecheck and the tests on Node 22.18 and 24 (a matrix, on ubuntu), and the guards and `npm run smoke` once.
  Windows and macOS are added by starting the workflow by hand with `all_systems`, which a release
  does once, since Actions minutes are shared across the account's repositories.
- Every link of a page into Orivon's repository names the commit `SOURCE.json` records (`blob/<commit>/<path>`) instead of
  `main`, and `check:docs-links` fails on a link that names another ref and, with `--against`, on a path Orivon does not
  hold at that commit; `release.yml` runs it against the public checkout it fetches.
- A template README and the skill link this repository's pages by their address in `main`, since both are copied out of the
  repository; `check:docs-links` resolves those addresses against the tree and fails on a relative link that leaves a
  template or skill folder.
- The pages and READMEs name the browser's own words ("Unpacked integrations" in Settings > Developer, the Unpacked view,
  `Add folder...`) and no longer say "Developer mode", which is on no screen.
- Every template README: no "(planned)", `onTheFly` among what to edit, the `package` block described as a field the next
  Orivon reads, a "Load it in Orivon" section (`web3-score` had none) that follows the recipe `orivon-sdk dev` prints or gives
  the three steps, a "Publish it" section that names the Orivon ID name, the one-time fee and staying reachable, and, after
  the install of vitest and the SDK packages, how to link them until they are published (the same in `docs/testing.md`).
- `docs/hosting.md` names the `component-rust` template; `docs/cli.md` and `packages/sdk/README.md` show no `orivon` key in
  the project file example and say it is optional; the exit code 2 of `packages/sdk/README.md` also covers an unknown
  target; `docs/publishing.md` gives the `reproduce` line as the listing writes it; `packages/sdk/README.md` and
  `packages/standards/README.md` open with who they are for.
- The command lines the pages quote follow the CLI's words: counts in the noun's own number (`1 integration`, `1 vector`),
  `Bundle sha256:...` as the card labels it, and a component or a `check` that says which steps load the folder, or that the
  Orivon this SDK is synced to has no Unpacked integrations; `packages/standards/README.md` names the compat entry's
  `reservedTwoLetterLabels` and its five recorded Orivon sources; `check:synced` says "Unpacked integrations present".
- Node runs the SDK from source with no flag. The two synced standards files that declared constructor parameter
  properties are plain TypeScript at the new Orivon commit, so every file the command line, the test host and the standards
  package load runs under type stripping (checked by importing each under Node 22.18 and 24 with the transform flag off):
  `orivon-sdk` no longer re-runs itself with `--experimental-transform-types`, `doctor` has no row for that flag, and the
  standards, integration and SDK `tsconfig.json` files and `tsconfig.build.json` keep `erasableSyntaxOnly` on, so a synced
  file that needs a transform fails the typecheck.
- `compat.json` gains the entry for Orivon at 53b541ee7, which loads an integration from a folder (Unpacked integrations,
  `developerMode: true`): `dev`, `check`, `test` and `doctor` print the browser's own steps instead of the from-source recipe.
- `check` holds `net` of a protocol as the browser's manifest reader does: an array of at most eight needs, each a
  `host:port` once (the browser's own grammar, now synced as `packages/standards/src/net-need.ts`) with a `why` of 1 to
  160 characters free of control, direction and zero-width characters, and `optional` a boolean. `"net": "any"` and a
  server with no port are problems, as are `net` on any other type (an unknown field).
- `check` holds `namespaces` to what the install plan routes: a non-empty list, each `*` or a dot and a label that
  starts with a letter and holds letters, digits and hyphens with none at the end (`.-bad`, `.bad-`, `.1a`, `.123` and
  `namespaces: []` are problems); `init` refuses the same labels. A warning for `*` and for a top-level domain ICANN
  delegates (`.box`, `.com`): the browser installs a resolver of one below its own engine row. The list is `tldts`, the
  package the browser asks, at the version the synced Orivon pins (a new dependency of `@orivon/sdk`, with a test that
  the two versions agree).
- `check --score-hints` says "eligible for Level 4" only for an entry whose type the browser's table gives no network of
  its own, or a protocol with `"net": []`; a protocol with no `net` (any public server), a network node, a tunnel, a data
  gatherer and a type that acts as a site does get the Level 3 cap. `docs/getting-judged.md` says what the Level 1 hint
  needs: a `listing.git` that is absent, never a placeholder (a warning) or an empty string (a problem).
- `pack` and `listing` stop, saying to run `check`, when `check` finds a problem in the project (exit 1, nothing written). The
  smoke expects that of `component-rust` before its build, and freezes that template's bundle hash (`smoke.bundleHash`) in
  place of a CID no command can compute for it.
- The pages say which exit code each case has: a project file whose `orivon` names no synced Orivon is exit 1, an unknown
  `--target` is exit 2, and a `test --code` or `--entry` that names nothing is exit 2.
- The sync records three more Orivon sources per commit (`src/main/integrations/reach-tables.ts`, `src/protocols/protocol.ts`,
  `src/integrations/reserved.ts`), reads the version of the public suffix package from Orivon's `package.json` at the
  commit, and writes `netNeedShape`, `reachClass`, `namespaceLabelPattern`, `unsafeTextPattern` and `publicSuffixList`
  into the entry of `compat.json`; `check:synced` rebuilds them. An entry synced before a field existed leaves its rule off.
- `init` takes its answers from standard input when that is a pipe or a file: each question no flag answers reads the next
  line, written with its question; an empty line, the end of the input and nothing on it give the default, a refused line is
  exit 1, and `--yes` reads nothing. Several lines pasted at a terminal in one write each answer the next question, where
  `init` waited for a line it had already received.
- `--config` takes the project folder as well as the file and reads `orivon.json` in it; a path that cannot be read says
  to pass the file or its folder. A folder that holds only `.git`, `.gitattributes`, `.gitkeep` or `.keep` is empty enough for
  `init`; an option given twice, `--template` included, is a usage error. `orivon-sdk --version` and `-v` print the SDK's
  version and the Orivon it is synced to.
- Each template ships a `package.json` holding `"type": "module"`, outside `site/` (the bundle and its CID do not change), so
  Node stops warning about a typeless `package.json` once vitest is installed; the template READMEs and `docs/testing.md` set
  the test dependencies up in order (install vitest, then link the SDK packages) and name `allowImportingTsExtensions`.
- The refusal of an asset or a bundle over its limit names the size and the limit, and one of two names that differ only in
  Unicode form or case names both with their code points. `hash`, `dev` and `init` print the files they wrote relative to
  the project's root (`site/.well-known/orivon.json`), as `pack` and `listing` print theirs.
- `hash` writes the `hash` of every entry that names a `module` or a `crx` (a `standard`, a component, a library, an
  extension), computed by the function `check` holds it to, into the manifest's own layout: where the member stands, or
  right after `module` or `crx`, so a second run writes nothing. `hash --check` and `pack` name each member that is stale
  (`assets`, a `hash` that is missing or differs with its entry and file, the ddoc), where `hash` left a `standard`
  entry's hash for the developer to compute by hand.
- The hash line of `hash`, `dev` and `init` counts the bytes of the bundle (every file the hash covers, the ddoc apart),
  where it counted the manifest's.
- `check` refuses a `standard` entry whose module is no valid standard or defines another code than the entry's, in the
  browser's words (`<module> defines <found>, and the site declared <code>.`); the browser refuses both at install.
- `test` reads the modules of the project's own `standard` entries itself, and says which the browser would refuse where
  it said the code had no standard. `createTestHost` takes `siteDir` for the same in a project's own tests; `modules`
  stays for standards from outside the project.
- `check` holds a `search` entry's `url` and `suggest`, and a `data-gathering` entry's `endpoint`, to the browser's rule
  for an https address, in its words: 1 to 2048 characters, no white space or unsafe character, written `https://`, no
  user name or password. The rule comes through the sync like the others: `src/loader/manifest/support.ts` is the ninth
  source recorded for the compatibility table, whose entry holds `httpsUrlRule` (an entry synced before it leaves the rule
  off), and `packages/standards/README.md` names it.
- `check` refuses three more manifests the browser refuses at install, in its words, with the member's path: a search `url`
  that does not hold `%s` exactly once (`integrations[0].url must carry the query exactly once, as %s: ...`), the `endpoint`
  of a data source that gathers `ipfs` or `bzz` records when it is more than a server alone on the default port
  (`integrations[0].endpoint must be the address of a server alone on the default port, such as https://host, got ...`; a
  server on this computer may name a port, and an `https` record's endpoint may carry a path), and the root's `support` when
  it is no object, has no `issues`, or its `issues` is no https address (`support.issues ...`, the rule above). The `%s` and
  the endpoint rule are said only once the https rule has accepted the address, as the browser reads it. All three come through the sync: the
  sync records `src/loader/manifest/integration-types.ts` and `integration-values.ts` as the tenth and eleventh sources,
  checks the statements of `searchUrl`, of the readers of `search` and `data-gathering`, of `nonDefaultPortOffComputer`, of
  `readSupport` and of `httpsUrl` against the ones the SDK reproduces (the placeholder, the origin pattern, the record types
  and the hosts on this computer are read from them, not typed here) and stops when one changes. The entry of `compat.json`
  holds `searchUrlRule`, `endpointOriginRule` and `supportIssuesRule`; an entry synced before them leaves the rules off.
  The sentences are looked up in the recorded sources by `scripts/rules-words.test.ts`.
- `check` reads the three data templates' fields as the browser does, with the member's path in each line. A catalogue's
  `feed` must be `ipfs://` and a content identifier of either version, and a score provider's `address` an `ipfs://` address,
  an ENS name or an https address (`integrations[0].address must be an ipfs:// address, an ENS name or an https: URL, got ...`);
  a `feed` that is a name or a web address says what the install says (`which the install refuses: This catalogue's feed is
  not at a content address...`). A verdict filed in another bucket than its `id` hashes to is a problem that names the file it
  belongs in: the bucket is the first `bucketHexChars` characters of the SHA-256 of the whole `id`, `sha256:` included. Three
  things are warnings, since the browser accepts them: a `feed` that is the identifier of none of the project's feed files
  (the `.json` files in the feed's format, whose identifier is computed the way `ipfs add --cid-version 1` does, by the same
  importer `pack` uses), an `example.com`, `example.net` or `example.org` address in a search `url` or `suggest`, a data
  source's `endpoint` or a score `address`, and the same placeholders `init` leaves when a flag skipped their question: it
  prints one warning line for each after writing the project. The templates still pass `check` as shipped. `example.net` is
  now a placeholder host of `listing.git` too. The rules come through the sync, which records six more sources (`src/broker/policy/pin.ts`,
  `src/integrations/catalogue-feed.ts`, `src/main/integrations/provider-checks.ts` and `run-refusals.ts`,
  `src/main/browsing/score-provider-client.ts` and `src/trust/score-provider.ts`, the twelfth to seventeenth), checks their statements and reads the patterns, the feed's format and
  size, the install's refusal words, the score folder, the subjects and the bucket's width and hash out of them; the entry
  of `compat.json` holds `addressRule`, `feedRule` and `scoreFilesRule`, and an entry synced before them leaves the rules
  off. The three template READMEs no longer say `check` does not read the data.
- `docs/types-and-codes.md` lists every place a site's own code `CODE@host` is written (the manifest's `standard` entry,
  `codes` and `uses`, the module file, the pages and the tests). The SDK sets none of them for you, so that the bundle is
  the bytes the browser reads.
- The `name-resolution` template ships without `onTheFly`, which the browser's own lookups never reach, so a name
  of its table is now answered. Its table answers `shop` with an `ipfs` record for a small site shipped beside it
  (`sample-site/`, with the steps to publish that folder or any CID) and `docs` with an `ipv4` record, and its README lists
  the record types and value forms of the synced Orivon and says what `onTheFly` would and would not do. The template
  writes 14 files where it wrote 13, and its packed CID changes, from `bafybeifw6mcwovz5xt3mwlypdavypoevacb6hrtc3hxps2z3vq3q7r2gbq`
  to `bafybeigol6zq3bxk3rwqe2gzbfslmolsuqcsf3e5d6mae2ztxyorgqozdq`.
- Two pages join `docs/`, which now holds thirteen: `name-resolvers.md` (the record types and value forms the browser keeps
  of a resolver's answer, `contentHash` as EIP-1577 hex included; which names reach a resolver; the narrowest profile to
  ask; what `test` and `--live` do and do not show) and `own-codes.md` (the whole path of a code of your own: the `standard`
  entry, an example `orivon-standard/1` module that passes the validator, which type provides it by the module's `kind`, the
  places the host is written, and the install, grant and missing-provider sheets a person meets). `own-codes.md` replaces the
  section of `types-and-codes.md` that was too short to follow; that page now says what `"*"` means as a namespace (every
  top-level domain no other resolver claims: `check` accepts it, `init` refuses it) and that `data-gathering` always needs
  `records` and runs as a page.
- `docs/manifest.md`, the skill and the name-resolution README say a `uses` row's `why`, like a `net` server's, shows under
  its grant in the install and update questions, quoted as the integration's own words, and on its Details page, and that a
  row asks a whole code and cannot narrow a group: ask `ETH_NET_0_1_READONLY` to read a chain.
- `docs/publishing.md` says which sites can offer an install (a name Orivon proves, or an `https` address; not `ipfs://<cid>`,
  and not a name an installed resolver serves) and what goes where. `docs/debugging.md` lists the `[integration-host] ...
  failed (<kind>)` and `use(<code>) -> null` lines, the whole host of an unpacked folder in a report, and the refusals of
  "Add from a site..."; `docs/testing.md` and `docs/getting-started.md` describe Reload, and the lines `dev` and `test`
  print as they print them. These words are those of Orivon builds newer than the synced one, and each says so.
- `docs/cli.md` lists every `init` flag of each template and names the doctor row `out folder`. `--target` takes the commit:
  a release version names an entry only when the compatibility table records one for it, and none does yet, so
  `--target v0.1.0` stays a usage error, now said in `docs/versioning.md` and the project file's table.
- The template READMEs name `docs/publishing.md` by its path in a clone of the SDK, where each linked this repository's
  address: a README is copied into a developer's project, and the skill's pages say the same of every doc they point to.
  The skill says to rewrite the template's words and `listing.description` before handing over, to run `pack` and `listing`
  while `listing.git` is a placeholder, to copy `doctor`'s Orivon row and never type a commit, to bring a library in as a
  file of `site/`, and where it lives until the packages are on npm (`npm link` puts none in the global modules).
  `check:docs-links` tells a page copied out of the repository to name a doc by its path.
- `network-node`, `tunnel`, `protocol`, `search`, `web3-score` and `component-rust` READMEs say what the browser does that the
  template could not show: the three edits `ETH_NET_0_1` plus `sendRawTransaction` needs; a tunnel reaches public addresses
  only, is offered per tab after "Make default", and a SOCKS5 opener with a stand-in relay for its test; `loadingScreen.detail`
  shows only in the plain screen; a search engine is a Web2 engine whose suggestions are asked of a public host only; a
  provider's verdict is capped by how the site loaded; names under a resolver open over https only.
- The `component-rust` template ships without `onTheFly`, as `name-resolution` does, because on-the-fly never serves the
  browser's own lookups; its README says it is added only if wanted. Its manifest changes, so the bundle hash its smoke
  freezes changes, from `sha256:5a86506b1a7449d42e9ff9cfda4bb5be297f30d22a76dc908b68cffb629d4201` to
  `sha256:6783b673e2a87eb67b19bd45e22a2935f9d96b161858ef3a93f7c7291cb6beae`. No other template's CID changes.
- The integration package page's test-host example uses `entryId: 'names'`, the id of the template's entry, and the contracts
  package page no longer says `@orivon/standards` is not held here.
- The sync reads the version a library is pinned to from the browser's `devDependencies` as well as its `dependencies`
  (the browser lists the libraries it bundles there), and reads a reserved scheme prefix named by a constant of its own file
  (`orvint`).
- `check` reads the number of labels a package name may have from the compatibility table, as it reads its length: the
  manifest's `id` is a package name of 2 to 8 labels and at most 120 characters, held by the first folder or site that adds
  it. The synced Orivon also reads a root `package` block (`summary`, `description`, `picture`, `gui`, `homepage`), gives the
  network-node entries `nodeKind`, and reserves the `orvint` scheme. No template's bundle hash changes.
- The pages no longer say that the card words, the Reload words, the failed-call log lines, the whole host of an unpacked folder
  in a report, the refusals of "Add from a site..." and the `contentHash` row of a resolver's answer belong to a build newer than
  the synced one: each was read against the synced Orivon again. `docs/testing.md`, `docs/getting-started.md`, `docs/publishing.md`
  and the skill say that a second folder or site with the `id` of one already added is refused, with the words the card shows,
  and to give each folder its own package name. `docs/manifest.md` describes the `package` block and `id`.
- A code a site defines itself is never run on the fly: the browser holds no definition of it until the person adds the site's
  `standard` entry, so a page that calls it is asked a question, and answered `null` after Allow, until then. `docs/own-codes.md`,
  `docs/manifest.md` and `docs/types-and-codes.md` say so, with the words of the question.
- `docs/debugging.md` and the tunnel template's README list the line written for a connection a tunnel's code would not open,
  what its words say, when Failing starts, and that the line carries the tunnel's own text only for a folder loaded for testing.
- The page runtime no longer writes an installed integration's own words to the report. When a function throws anything but
  `refuse(...)`, its line was `<CODE>.<function> failed: <message>` for every integration, and the browser relays `console.error`
  to `orivon://report`; it is now that line for a folder loaded for testing and `<CODE>.<function> failed: threw <error name>`
  (`threw TypeError`) for an installed integration, whose message may hold a name a person looked up. The helper reads the
  folder's host, `https:` and a label under `unpacked.invalid` made of the folder's name, a hyphen and eight hexadecimal digits, as
  the browser's `isLoadedForTesting` does, and the `refuse` documentation says where the words show. The sync records two more
  sources (`src/integrations/unpacked-origin.ts` and `src/main/integration-host/channel-failure-log.ts`, the eighteenth and
  nineteenth), checks their statements and reads the protocol, the host and the label's pattern out of them into `unpackedHostRule`
  of `compat.json`; the runtime cannot import the table, so a test holds the three constants of `index.js` equal to it. The test
  host serves its page at `https://integration-00000000.unpacked.invalid` unless `createTestHost` is given an `origin`, so a page
  tested there logs as a folder does. The four templates that copy the runtime (`name-resolution`, `network-node`, `protocol`,
  `tunnel`) have new `smoke.cid` values; the other four do not.
- `init` with no `--package` and no answer takes the package from the folder it writes to: the template's prefix and the
  folder's name when that is a valid package label (`init my-names` writes `com.acme.my-names`), else the template's default,
  which is also the default the question shows. A second project no longer collides with the first on one package name. No
  template's bundle hash changes. `docs/cli.md`, `docs/getting-started.md`, `docs/testing.md` and the skill quote the rule.
- `docs/debugging.md` says what a line whose principal ends `#<id>.under-test` is (the install's check of the integration, in a
  host of its own), what the page runtime writes for a thrown error, and the refusals `<name> is added already.` and
  `<origin> does not offer any integrations.` (a site with no manifest) of "Add from a site...", and that `could not read what
  <origin> offers` is a manifest that does not parse. The tunnel template's README gives the form of a `refuse` message (`: "..."`)
  and of a thrown error (`; the code said: "..."`) in the line for a connection that did not open.
- The sync reads the failure log's `replied` member by what it must guarantee and no longer by one statement: `detail`, the
  integration's own words, is read only as `ownText ? detail : undefined`, in the line for the install's check as in any other, and
  at least once. A line that names it unguarded, or a member that never writes it, stops the sync. The compatibility table gains the
  entry for the Orivon at 9040ed78d, which holds what the entry for be57186ef holds: no synced file of the contracts, the standards
  or the official entries changes, and no template's bundle hash or packed CID does.
- `docs/types-and-codes.md`, `docs/manifest.md`, `docs/name-resolvers.md`, the skill and the name-resolution README say the
  `why` of a `uses` row and of a `net` server shows under its row in the install and update questions as `<integration name> says:
  "<why>"` (an optional server's after `Off until you turn it on.`), so the person never reads it as the browser's.
- `docs/manifest.md`, `docs/own-codes.md`, `docs/debugging.md` and the skill's traps say that "Use the site's own <name>" in the
  missing-provider sheet starts the integration's host when the person presses Continue, before the page's next call, and that a
  call whose deadline comes before the host has connected or before its document has called `provide` ends as `timeout`, with
  `the call's deadline came while the integration's host was still starting` or `the call's deadline came before the integration's
  document called provide for this code` in the log; `the integration has not provided this code` is `unavailable`, three seconds
  after the host connected.
- `docs/debugging.md` and `docs/testing.md` say that a vector of the install's check that expects a refusal writes
  `<principal> (install check) <code>.<function> refused (<kind>)` as news, not a warning, in a budget of its own, and that a
  check host that ends with code 0 writes nothing while a crash still warns.
- The tunnel template's README says what Make default does: it asks "Use <name> as the default tunnel?" and, on "Use <name>",
  switches the tunnel on and sets the Default tunnel of Settings > Tunnels, which Make default and that page both write; and what
  the pages of a tunnel show of its code's words: a `refuse` message quoted for any tunnel, and for a folder loaded for testing
  the words of a thrown error, `the tunnel's code failed; the code said: "<words>"`, cut at 120 characters.

### Removed

- The check of a protocol's `net` list (`rules/net.ts`, its words and tests) and the `--score-hints` lines that read it: Orivon no longer
  reads `net` on a protocol, whose servers are patterns in the entry's `capabilities.net` as a site's are, and against the synced Orivon a
  `net` member is an unrecognised field that skips the entry. A protocol is now hinted from the browser's reach table, as every other type
  is. `@orivon/standards` no longer exports `MAX_NET_NEEDS`, `MAX_NET_SERVER`, `MAX_NET_WHY`, `parseNetServer`, `protocolReachOf` and
  `ProtocolReach`, the template `protocol` no longer writes `"net": []`, and `docs/types-and-codes.md` and `docs/getting-judged.md` drop
  what they said of it.
- `check:public-words`, its test, its place in `npm run check`, CI and the release, and the `.private-words.json` and `ORIVON_SDK_PRIVATE_WORDS` it read: the repository holds no check of
  a list of words.

### Fixed

- `init` ends a new project that pnpm installs with `pnpm exec orivon-sdk start`, where it said `npx orivon-sdk start`, which
  fails on Windows with `Cannot find module` for a folder beside the project: npx starts the `.cmd` launcher pnpm writes by its
  quoted name, and cmd then gives the current folder for the launcher's own (`%~dp0`).

- `init` installs a new project on Windows without Node's DEP0190 warning (`Passing args to a child process with shell option true
  can lead to security vulnerabilities`), which every developer saw under `npx orivon-sdk init`: the shell that starts the package
  manager's `.cmd` file gets the whole line, `npm install`, where it got its arguments apart.

- A hook has 60 s: removing the projects a test file built took over the default 10 s on Windows.

- `next-real.test.ts` ends the `next dev` it started with taskkill on Windows, which has no process groups: `process.kill(-pid)`
  threw ESRCH there and left Next running in the fixture folder.

- `desktop-both.test.ts` runs on Windows: its stand-in npm is a Node script with a `.cmd` launcher on a PATH joined with the
  system's separator, the packages are linked as junctions, and Vite's program gets the launcher npm would write, where a file
  symlink needs Developer Mode. `stand-in.ts` gains `writeLauncher` for that.

- The specs that run the command line four times, or npm once for each package, have 180 s, and a run of the command line in the
  conformance tests ends after 60 s where it ended after 20 s: on Windows a build takes 20 s and more in a full run, and the four
  runs of the report rows took over 60 s there.

- The smoke names a file of the desktop page with `/` between folders on Windows too, where it wrote
  `dist-orivon/assets\index-a.js`.

- A spec has 60 s by default, where it had Vitest's 5 s: a spec that starts git, npm or node takes seconds on Windows, which
  starts a program many times more slowly than Linux (up to 30 s for one spec alone, more in a full run). The spec of a folder of
  3,000 files has 180 s: about a minute there.

- The `build` specs that run the command line keep ComSpec in its environment on Windows: the build command runs in the shell,
  which Windows finds by ComSpec, and with PATH alone it was not found (`spawnSync cmd.exe ENOENT`).

- `electron-start-dev.test.ts` takes the code Windows ends a killed dev server with: there `kill` sends no signal and ends the
  program with 1, which the shell reports as its own, and `start` says so (`exited with 1`).

- `test-command.test.ts` skips on Windows the spec of a module script that throws as it loads: in the test runner the module is
  run by Vite's runner, which names it `C:/…` in the stack, where Node, which `orivon-sdk test` runs in, names it by its file URL,
  as the command reads it.

- The dev proxy's specs of an answer given before a posted body was read are skipped on Windows. There a server that closes a
  connection while the body is still coming resets it, and the system drops what the other end had received and not yet read: the
  answer is lost, on the way to the proxy and on the way to the browser. Plain Node, with no proxy, loses a 413 so in 16 of 20
  rounds there.

- `watch-tree.test.ts` counts an edit once on Windows, where the system reports one write as two changes (its size, then its
  time): each reader of the watch waits for a quiet moment before it acts, so the second report does nothing, and there the spec
  asks only that the file is named.

- The tests skip on Windows what a folder there cannot hold. A link to a file takes an administrator or Developer Mode (`EPERM` on
  `symlink`), the system keeps no executable bit, and a name the browser refuses (`bad:name.js`, `a|b.txt`, `CON.txt`, a U+2028)
  cannot be written, or, with a `:`, writes the stream of another file. The same specs still run on Linux and macOS.

- The tests compare a path as Windows writes it. They compared a path the system or TypeScript gives, which joins folders with `\`
  and with `/` there, against one written with `/` (the desktop main file, detection, the static build, init in an Electron app,
  the SQLite engine of a process, a webpack alias, the type checks of the pages, the standards configs, `require.resolve` of the
  package), and a path the sync resolves, which gains a drive there (`C:\x\orivon`).

- The conformance tests that run `start` end it with what it started on Windows: `kill` ends a process there at once, before
  `start` can end its dev server, so the server outlived the test, kept the folder (`EPERM` when the suite removed it) and held
  the output open (the ready line's row timed out after 60 s). There the run is ended with `taskkill /T`, as `start` ends its own.

- The tests of `init` that install a new project run on Windows: the package manager they put on the PATH in place of npm, pnpm,
  yarn and bun was a POSIX shell script on a `:`-joined PATH, which Windows' shell cannot run (`'npm' is not recognized`, 37
  tests). `tests/stand-in.ts` writes it once as a Node script with a `.cmd` file and a shell script that start it, on a PATH joined
  with the system's own separator.

- `vite-few-files.test.ts` lists what a build wrote with `/` between folders on every system, as it compares them, where it took
  Windows' `\` from the path.

- A Web3site that Vite builds on Windows keeps the shim's licence notice (`/*! ... MIT License ... */`): the files a bundle holds are
  read in the system's own separators before they are matched to the shim's folder, where Vite names them with `/` and the folder was
  matched with `\`, so no notice was found and the minifier's copy without it was shipped.

- The tests that link a folder into a project's `node_modules` (Vite, a bundler, `orivon-sdk`) make the link a junction, which
  Windows lets any user make, where a directory symlink needs an administrator or Developer Mode (`EPERM`, 33 tests). Elsewhere
  Node makes the same symlink as before.

- `npm run smoke` makes the one commit a Next.js template's build id is read from on Windows too: it named `os.devNull` as git's
  global configuration, which Git for Windows cannot open (`git init` ended with exit 128), and names `/dev/null`.

- The sync and `check:synced --against` read a commit's files with their own line ends on Windows: `git archive` writes text files
  as git would check them out, CRLF under Git for Windows' default `core.autocrlf=true`, so every copy was refused for holding a
  carriage return. It is now run with `core.autocrlf=false` and `core.eol=lf`.

- The git checkouts the sync tests make read no configuration of the computer on Windows too: they named `os.devNull` (`\\.\nul`),
  which Git for Windows cannot open, so `git init` ended with exit 128 in 97 tests; they name `/dev/null`, which git reads as an
  empty file on every system.

### Fixed

- `init` ends a new project that pnpm installs with `pnpm exec orivon-sdk start`, where it said `npx orivon-sdk start`, which
  fails on Windows with `Cannot find module` for a folder beside the project: npx starts the `.cmd` launcher pnpm writes by its
  quoted name, and cmd then gives the current folder for the launcher's own (`%~dp0`).

- `init` installs a new project on Windows without Node's DEP0190 warning (`Passing args to a child process with shell option true
  can lead to security vulnerabilities`), which every developer saw under `npx orivon-sdk init`: the shell that starts the package
  manager's `.cmd` file gets the whole line, `npm install`, where it got its arguments apart.

- A hook has 60 s: removing the projects a test file built took over the default 10 s on Windows.

- `next-real.test.ts` ends the `next dev` it started with taskkill on Windows, which has no process groups: `process.kill(-pid)`
  threw ESRCH there and left Next running in the fixture folder.

- `desktop-both.test.ts` runs on Windows: its stand-in npm is a Node script with a `.cmd` launcher on a PATH joined with the
  system's separator, the packages are linked as junctions, and Vite's program gets the launcher npm would write, where a file
  symlink needs Developer Mode. `stand-in.ts` gains `writeLauncher` for that.

- The specs that run the command line four times, or npm once for each package, have 180 s, and a run of the command line in the
  conformance tests ends after 60 s where it ended after 20 s: on Windows a build takes 20 s and more in a full run, and the four
  runs of the report rows took over 60 s there.

- The smoke names a file of the desktop page with `/` between folders on Windows too, where it wrote
  `dist-orivon/assets\index-a.js`.

- A spec has 60 s by default, where it had Vitest's 5 s: a spec that starts git, npm or node takes seconds on Windows, which
  starts a program many times more slowly than Linux (up to 30 s for one spec alone, more in a full run). The spec of a folder of
  3,000 files has 180 s: about a minute there.

- The `build` specs that run the command line keep ComSpec in its environment on Windows: the build command runs in the shell,
  which Windows finds by ComSpec, and with PATH alone it was not found (`spawnSync cmd.exe ENOENT`).

- `electron-start-dev.test.ts` takes the code Windows ends a killed dev server with: there `kill` sends no signal and ends the
  program with 1, which the shell reports as its own, and `start` says so (`exited with 1`).

- `test-command.test.ts` skips on Windows the spec of a module script that throws as it loads: in the test runner the module is
  run by Vite's runner, which names it `C:/…` in the stack, where Node, which `orivon-sdk test` runs in, names it by its file URL,
  as the command reads it.

- The dev proxy's specs of an answer given before a posted body was read are skipped on Windows. There a server that closes a
  connection while the body is still coming resets it, and the system drops what the other end had received and not yet read: the
  answer is lost, on the way to the proxy and on the way to the browser. Plain Node, with no proxy, loses a 413 so in 16 of 20
  rounds there.

- `watch-tree.test.ts` counts an edit once on Windows, where the system reports one write as two changes (its size, then its
  time): each reader of the watch waits for a quiet moment before it acts, so the second report does nothing, and there the spec
  asks only that the file is named.

- The tests skip on Windows what a folder there cannot hold. A link to a file takes an administrator or Developer Mode (`EPERM` on
  `symlink`), the system keeps no executable bit, and a name the browser refuses (`bad:name.js`, `a|b.txt`, `CON.txt`, a U+2028)
  cannot be written, or, with a `:`, writes the stream of another file. The same specs still run on Linux and macOS.

- The tests compare a path as Windows writes it. They compared a path the system or TypeScript gives, which joins folders with `\`
  and with `/` there, against one written with `/` (the desktop main file, detection, the static build, init in an Electron app,
  the SQLite engine of a process, a webpack alias, the type checks of the pages, the standards configs, `require.resolve` of the
  package), and a path the sync resolves, which gains a drive there (`C:\x\orivon`).

- The conformance tests that run `start` end it with what it started on Windows: `kill` ends a process there at once, before
  `start` can end its dev server, so the server outlived the test, kept the folder (`EPERM` when the suite removed it) and held
  the output open (the ready line's row timed out after 60 s). There the run is ended with `taskkill /T`, as `start` ends its own.

- The tests of `init` that install a new project run on Windows: the package manager they put on the PATH in place of npm, pnpm,
  yarn and bun was a POSIX shell script on a `:`-joined PATH, which Windows' shell cannot run (`'npm' is not recognized`, 37
  tests). `tests/stand-in.ts` writes it once as a Node script with a `.cmd` file and a shell script that start it, on a PATH joined
  with the system's own separator.

- `vite-few-files.test.ts` lists what a build wrote with `/` between folders on every system, as it compares them, where it took
  Windows' `\` from the path.

- A Web3site that Vite builds on Windows keeps the shim's licence notice (`/*! ... MIT License ... */`): the files a bundle holds are
  read in the system's own separators before they are matched to the shim's folder, where Vite names them with `/` and the folder was
  matched with `\`, so no notice was found and the minifier's copy without it was shipped.

- The tests that link a folder into a project's `node_modules` (Vite, a bundler, `orivon-sdk`) make the link a junction, which
  Windows lets any user make, where a directory symlink needs an administrator or Developer Mode (`EPERM`, 33 tests). Elsewhere
  Node makes the same symlink as before.

- `npm run smoke` makes the one commit a Next.js template's build id is read from on Windows too: it named `os.devNull` as git's
  global configuration, which Git for Windows cannot open (`git init` ended with exit 128), and names `/dev/null`.

- The sync and `check:synced --against` read a commit's files with their own line ends on Windows: `git archive` writes text files
  as git would check them out, CRLF under Git for Windows' default `core.autocrlf=true`, so every copy was refused for holding a
  carriage return. It is now run with `core.autocrlf=false` and `core.eol=lf`.

- The git checkouts the sync tests make read no configuration of the computer on Windows too: they named `os.devNull` (`\\.\nul`),
  which Git for Windows cannot open, so `git init` ended with exit 128 in 97 tests; they name `/dev/null`, which git reads as an
  empty file on every system.

### Synced from Orivon

- Synced from Orivon at 389060ba5 (no release)
- Synced the listing reader from the Store site at 373f89c72
- Synced from Orivon at 53b541ee7 (no release)
- Synced from Orivon at be57186ef (no release)
- Synced from Orivon at 9040ed78d (no release)
- Synced from Orivon at d5f674039 (no release)
- Synced from Orivon at e45fe72ce (no release)
- Synced from Orivon at 7b536ff42 (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at cd642bf13
- Synced the documentation pages the conformance tests read from the docs checkout at cef30f05a
- Synced from Orivon at 8b0685c93 (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at a896d259c
- Synced the documentation pages the conformance tests read from the docs checkout at a3353c303
- Synced the documentation pages the conformance tests read from the docs checkout at 01f0a08d8
- Synced the documentation pages the conformance tests read from the docs checkout at 6e80cd2fd
- Synced the documentation pages the conformance tests read from the docs checkout at df4f0f62a
- Synced the documentation pages the conformance tests read from the docs checkout at 8fa142482
- Synced the documentation pages the conformance tests read from the docs checkout at 132263829
- Synced the documentation pages the conformance tests read from the docs checkout at 6b1090cca
- Synced the documentation pages the conformance tests read from the docs checkout at 0a050714e
- Synced the documentation pages the conformance tests read from the docs checkout at 36d69f524
- Synced the documentation pages the conformance tests read from the docs checkout at 1dba19f02
- Synced the documentation pages the conformance tests read from the docs checkout at efd0c9f29
- Synced the documentation pages the conformance tests read from the docs checkout at e5ed43b73
- Synced the documentation pages the conformance tests read from the docs checkout at 14d13479c
- Synced the documentation pages the conformance tests read from the docs checkout at 3cc071674
- Synced the documentation pages the conformance tests read from the docs checkout at 6d07a62ae
- Synced the documentation pages the conformance tests read from the docs checkout at 3d1d6d5c5
- Synced the documentation pages the conformance tests read from the docs checkout at 8ceb7e661
- Synced the documentation pages the conformance tests read from the docs checkout at 2bbede96a
- Synced the documentation pages the conformance tests read from the docs checkout at 9790a124e
- Synced the documentation pages the conformance tests read from the docs checkout at b4b2bfaee
- Synced the documentation pages the conformance tests read from the docs checkout at 4397c6e2f
- Synced from Orivon at 88b232287 (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at 507015e99
- Synced the documentation pages the conformance tests read from the docs checkout at 1bc056010
- Synced the documentation pages the conformance tests read from the docs checkout at 4cd51a497
- Synced from Orivon at 9c7675f1f (no release)
- Synced the documentation pages the conformance tests read from the docs checkout at 8c0c10392
- The conformance suite's row for a picked path on `docs/build/web3sites.mdx` holds the sentence as the page says it now: most of the synchronous `fs` calls on the
  path `showOpenDialog` answers throw `ENOSYS`, and `existsSync` answers. It reads the note of `showOpenDialog` in the shim's table and in the table the page
  shows, and the shim's source for the refusal that comes before any wire and for the two calls that answer from the table of picks, `existsSync` and
  `readlinkSync`. It replaces the row that held the older sentence, so the count stays at 405 rows, none expected to fail. The page's `fetch()` of an address
  that `orivon.fetch` refuses has no row: what it does is the browser's, and no synced contract or table states it. Nothing under `src/` or `templates/` changed.
- Synced the documentation pages the conformance tests read from the docs checkout at 201416389
- Synced the documentation pages the conformance tests read from the docs checkout at 8331a449f
- Synced the documentation pages the conformance tests read from the docs checkout at d99264a8b
- Synced the documentation pages the conformance tests read from the docs checkout at a3a85cc1a
- Synced the documentation pages the conformance tests read from the docs checkout at d308382b9
- Synced the documentation pages the conformance tests read from the docs checkout at 2fca23da4
- Synced the documentation pages the conformance tests read from the docs checkout at 44bb0493a
- Synced the documentation pages the conformance tests read from the docs checkout at 40b0b7f1d
- Synced the documentation pages the conformance tests read from the docs checkout at 0d7d43796
- Synced the documentation pages the conformance tests read from the docs checkout at a371de324
- Synced the documentation pages the conformance tests read from the docs checkout at d6ccc00c6
- Synced the documentation pages the conformance tests read from the docs checkout at 4e77ea906
