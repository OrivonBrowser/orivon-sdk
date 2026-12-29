# Parts that travel apart

A program is built at one time, its page at another: a developer can rebuild one and not the other, a kept page can meet a new program, an older browser can meet a new C library. Each pair that must match says so when it does not.

## The graphics libraries and the decoder

The OpenGL, desktop OpenGL and Vulkan libraries are linked into the program; their decoder is in the page. The first word a library says on `ORIVON_GPU` is its API and its version, `gl orivon-protocol-gl:<made>.<sum>`.

- `<sum>` is over the library's sources that both sides must agree on: the ring (`gpu/ring*`), its own C sources and generated tables, and `orivon_frames_v1`, without comments and layout. `<made>` is when the sum last changed, which tells the older of two.
- Nobody raises a number: `node gpu/protocol.mjs` rewrites `gpu/protocol.h`, `src/display/protocol.ts` and `plugin/protocol.js`. The libraries' `build.sh` and a unit test fail while they are stale.
- A change to a library's code therefore refuses programs linked before it, also where the two would still have agreed. Link them again.

| Meets | What happens |
|---|---|
| A program older than the page, versions or none | The page says so in one line, with what to run, and closes the connection: EGL answers `EGL_NOT_INITIALIZED`, Vulkan finds no device, and a toolkit draws by the processor |
| A program newer than the page | The same, and the line says to update the page |
| A program with a version, a page from before there were versions | The page says the ring is of another version; the library says the page may be older than the program |
| Either, at the build of the site | The plugin reads the version from the program's bytes (and from modules among its files) and stops with the page's sentence |

`tests/versions/` keeps programs built before there were versions, and runs them in the page (`node tests/versions/run.mjs`, with `SHIM` set).

## Other pairs

| Pair | How a mismatch is told |
|---|---|
| The C library's memory file calls (10025, 10026) and the host | An older host says it does not answer the Linux call 10025; the C library says that windows drawn through shared memory stay empty, and what to update. 10026 follows only a 10025 that was taken |
| Any other call of the C library the host does not know | The host names the number once; the call fails with `ENOSYS` |
| `orivon_frames_v1`, the libraries and the Wayland server | A display without the global: the library says it cannot show what it draws. A change to the protocol also changes both graphics versions |
| `naga.wasm` and the Vulkan decoder | `VERSION` in `gpu/vk/naga/src/lib.rs`, raised by hand with its source: the decoder says which version it has and needs, and how to build both |
| The page, its Workers and the program host bundled with them | One package, copied together at each build of a site. A tab that kept an older page is reloaded; nothing else tells this pair apart |
