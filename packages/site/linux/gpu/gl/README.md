# libEGL, libGLESv2 and libwayland-egl over WebGL2

OpenGL ES 3.0 and EGL 1.5 for programs on the display of this repository. The libraries are static, with pkg-config files:
`build.sh fork|eh <prefix>`, with the C library's `scripts/env.sh` sourced and libwayland's headers in `<prefix>/include`.

A call with no answer goes into the command ring (`../ring.h`) and returns at once; a call with one waits for the display
Worker on a futex. What the library can tell by itself never crosses: bindings, the state that the program's calls
set (`kept.c`), pixel store, limits after the first question, extension strings, uniform and attribute locations after
the first question, the status of a framebuffer until a call changes it, and fences. A running frame asks nothing.
`src/display/gl/` is the other end.

| File | What it holds |
|---|---|
| `gen.mjs`, `gen-lists.mjs` | From Khronos's `gl.xml`: opcodes, the stubs and decoder of the calls that are plain numbers |
| `../protocol.mjs` | The version the library says first, made from its sources: rewrite after a change (`node gpu/protocol.mjs`; `docs/versions.md`) |
| `core.c` | The current context and how a record is sent |
| `state.c`, `objects.c` | Bindings; names, which the library gives out itself, each kind from 1 as on a driver, and fences |
| `kept.c` | The state the program's calls set, answered here |
| `draw.c`, `data.c`, `textures.c` | Attributes with client-side arrays, buffers with mapped ranges, images |
| `query.c`, `shaders.c` | Questions, shaders and programs |
| `egl-*.c`, `wayland-egl.c` | EGL, and the window a Wayland program hands to it |

## What is not as on a driver

- At most one frame of a window is on its way with swap interval 1, two with interval 0: each program's decoder is a
  Worker of its own, and an unbounded backlog to the renderer leaves the canvas blank (`tests/gl/unthrottled.sh`). A frame not shown within a
  second is given up, so a hidden tab slows the program and never stops it.
- `eglSwapBuffers` waits for its Worker to take the frame: one round trip a frame (about 0.07 ms).
- While nothing the program draws is seen, a swap takes a second, whatever the swap interval; it wakes at once when seen.
- After the card is reset, `eglSwapBuffers` fails with `EGL_CONTEXT_LOST`; a context made after that draws again.
  Where a program makes none within three seconds (GTK does not), its windows stay black, and the page tells the person to reload.
  Where the browser can give no context yet, `eglCreateContext` waits for one, 4 s at most.
  `EGL_EXT_create_context_robustness` is not offered.
- Images and buffers of a program take at most 2 GiB of the card, of a page 4 GiB; past that a call leaves
  `GL_OUT_OF_MEMORY` and is not made.
- `glGetError` answers from the library where it can. Once a window has been swapped, the errors of calls that only
  draw or set state are looked for at the next swap and told by the first `glGetError` after it; a call that makes
  something, or whose arguments were odd, is still asked about at once, at the cost of a round trip.
- A fence has always passed: what a program hands over is copied at the call, and reading a result back waits in the
  call that reads it.
- Contexts that share objects share one WebGL2 context. Each keeps its own state, put back when it is made current.
  WebGL has one error for all of them, so an error one leaves may be told to another that asks first.
- What contexts share (buffers, textures, programs and what is known of them) is under one lock, and threads may change the
  same objects at once (`tests/gl/threads.c`).
- A second window of a program is drawn into a framebuffer of its own and copied once at each swap.
- EGLImages work between contexts that share. Contexts that do not share have no way to each other's textures.
- `GL_BGRA` pictures are kept as RGBA, their bytes swapped on the way. There are no program binaries. Desktop OpenGL 2.1 is `libGL` (`libs/gl4es.sh`).
- What WebGL2 refuses and ES allows, and what is given by copies or in the shader, is in `docs/opengl.md`.
- Contexts that do not share objects, made current on one surface, each draw into a picture of their own (WebGL shares
  no pixels between contexts); it is said on the console.
- A program may have 4 share groups (WebGL contexts, what a browser keeps in a Worker), 64 contexts and 256
  surfaces; the programs of a page 16 share groups together. A shader that takes long to compile holds the whole
  page's drawing (the browser compiles in the card's one process), not the page's input or its other programs' work.
  OpenGL ES 3.1 and 3.2 are refused with `EGL_BAD_MATCH`.

## Conformance

`docs/opengl.md` has what dEQP finds, each failing group with its cause. `tests/gl/run.sh` is the quick check: the
same scenes on Mesa and in a tab, compared line by line; `tests/gl/desktop.sh` the same for `libGL`; `tests/gl/native.sh` what the library keeps for itself,
under a memory checker; `tests/gl/tab-cases.mjs` the decoder alone, from rings written by hand.
