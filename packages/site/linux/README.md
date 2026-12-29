# The window of a Linux program

`orivon-sdk` uses this folder to make a site of a program written for Linux with a window: a display server that runs
in a Worker of the page, the page around it, the libraries a program is linked with, and the tool that builds it.

| Path | What it is |
|---|---|
| `site.js` | What makes the site: the program, its files and the display beside it |
| `tool.js`, `tool/` | Building a program: the compiler kit, the libraries, the project's own build |
| `src/seams.ts` | What the program host, the display Worker and the page say to each other |
| `src/display/` | The display Worker: the Wayland server and the renderer; `decoder/` is the Worker each program that draws with OpenGL or Vulkan gets |
| `src/page/`, `src/sound/`, `src/session/` | The page's side, the sound server and the session bus |
| `serve/` | What a site is given of the program and of what it reads |
| `gpu/` | The EGL, OpenGL ES and Vulkan libraries a program is linked with |
| `libs/` | Recipes of the toolkits and what they stand on; `libs/pack/` builds the archives that are downloaded |
| `build/` | How the page and the Workers are bundled: in a checkout on first use, into `dist/` |
| `programs/` | Recipes of released programs that are built to prove the display |
| `tests/` | Programs in a real tab, compared with the same programs on Linux |
| `docs/` | How it is made and measured; the page for developers is under the SDK's `docs/` |
| `downloads.json` | The files too large for npm: where they are, their sizes and SHA-256 |

## Size and start

`libs/common.sh` builds meson projects optimised (`MESON_SMALL`). A site serves a program without debug information and
names, rewritten once ahead so that a browser compiles it while it arrives, with a gzip copy for a server that compresses
nothing. `scripts/small.mjs <program.wasm>` does the same for any server, with a brotli copy too.

A site's file holds 64 MiB at most. A program larger than that once rewritten is served as its gzip copy alone
(`gzipOnly` in `app.json`): the page unpacks it as it arrives and checks it against the program's SHA-256.

`scripts/kind.mjs <program.wasm | objects | libraries>` says whether a program needs the build that can fork. That build
is about half as large again in code. A program that only calls `posix_spawn`, `popen` or `system` does not need it; a
library that forks makes its program need it.

## The Vulkan library and its tests

`gpu/vk/build.sh <fork|eh> <prefix>` builds `libvulkan.a` (after `libs/vulkan-headers.sh` and `libs/wayland.sh`);
`gpu/vk/naga/build.sh` builds the shader translator. `tests/vk/build.sh <out>` then `node tests/vk/run.mjs <out>` compares
the test programs with the same programs on Linux.

The tests that need no browser and no compiler run with the SDK's `npm test`; the others with `npm run test:linux`.
