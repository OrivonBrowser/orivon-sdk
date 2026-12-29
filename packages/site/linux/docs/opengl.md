# OpenGL here: what passes, what does not, and why

Khronos's dEQP (`opengl-es-cts-3.2.12.0`) in a headless tab (WebGL2 on SwiftShader, pbuffer RGBA8888 D24S8, 256x256),
built with these libraries. On Linux against Mesa's llvmpipe the groups compared pass whole but for cases not supported.

## Every failing group, traced

| Group | Failure | Cause | Now |
|---|---|---|---|
| buffer, vertex_arrays, draw | one buffer for indices and vertices; `GL_FIXED`, odd strides and offsets from a buffer | WebGL refuses both | mended: a second WebGL buffer of the same bytes; a packed copy, made again when the source changes |
| ES 2 and 3 buffer copy | copy between the two copies of one buffer | WebGL copies only between buffers of one kind | mended |
| vertex_arrays | 2_10_10_10 from the program's memory | the library took an element for 16 bytes, it is 4 | mended |
| every group that throws | the harness ended the run at the first C++ exception | the harness gave no environment | mended (`tests/gl/program-worker.mjs`) |
| lifetime, state_query | a deleted shader or program still held lost its name | the decoder dropped it | mended |
| transform_feedback | `glBindTransformFeedback` after a deleted query | `glFinish` asked a deleted query for its result | mended |
| ubo | `shared`, `packed` blocks do not compile | WebGL takes std140 alone | mended: std140 is a legal such layout |
| texture.swizzle | no swizzle | WebGL has none | mended in the shader (see below) |
| primitive_restart | enable of the fixed index; a draw of zero indices from memory | WebGL has no switch; the library sent an address | mended |
| attribute_location | two attributes at one location | WebGL refuses the link | mended where a free location is left; the rest (every location taken, or matrices that overlap in part) refused |
| buffer (ES 2 `write.use.index_array`, ES 3 `render_as_index_array`) | byte index 255 ends the primitive | WebGL restarts at the fixed index always | refused by WebGL (shown by widening the indices to 16 bits: the cases then pass, except where the fix for copy bindings was also needed) |
| fragment_ops (836 of 1923) | different stencil reference or mask front and back; constant colour with constant alpha in one blend | WebGL refuses the draw or the call | refused by WebGL, said once on the console |
| state_query `depth_range_*` | near greater than far | WebGL refuses it | refused by WebGL |
| fbo.completeness | a renderbuffer or texture format complete here and not on a driver, or another status | WebGL2's own completeness rules | refused by WebGL |
| ES 3 fbo (28 of 2077): render, color | rendering into `GL_RGB16F` is an incomplete attachment | WebGL2 has no three-channel float colour buffer (traced on three cases; the others with the same message or `GL_INVALID_ENUM` are taken to be the same, provisional) | refused by WebGL |
| transform_feedback, not supported | arrays captured; more components than the limit | WebGL does not capture arrays; its limits are smaller | refused by WebGL |
| vertex_array_objects.all_attributes | a disabled integer attribute whose value was never set | WebGL wants the value's type to match the shader's | refused by WebGL, not mended |
| lifetime `gen`, `bind_no_gen` | binding a name never generated makes the object; `glIsSampler` is false before first use | the library does not check names | not mended |
| shaders (ES 2; run to the harness limit: 7682 passed, 22 failed) | ESSL 1.00 indexing by other than a constant or loop index; `defined` made by a macro; a local that hides a parameter; `glDepthRangef` near above far | the browser's shader compiler and WebGL refuse them | refused by WebGL |
| negative_api | the error code of a wrong call differs, or WebGL raises one where ES raises none (a draw with no program) | WebGL's and the library's checks are not ES's to the letter | not mended: only programs that are already wrong see it |
| fence_sync.client_wait_sync_finish | a fence is not yet signalled right after `glFinish` | WebGL updates a fence's state only between tasks | mended: the library answers that a fence has passed |

## What a game asks that WebGL refuses

| What a program does | Why it failed | Now |
|---|---|---|
| draws with a uniform block it declares and never reads, with no buffer behind it | WebGL refuses the draw; OpenGL ES leaves the values undefined | a buffer of zeros stands behind the block until the program binds one |
| backs a uniform block with a buffer, or a range of one, that is shorter than the block. A C structure is often so: Mesa counts a block in whole vec4s, so 584 bytes are 592 on a card and enough in SwiftShader | WebGL refuses the draw; drivers read what is there | the buffer is made longer once and keeps what it holds, with zeros behind it |
| reads the depth buffer it is drawing against, with nothing writing it (deferred shading, soft particles) | WebGL refuses every such draw | the draw reads a copy, made again after the depth changed: one blit |

What is done in WebGL's place (these, the second buffer of one name, the packed attributes, the swizzle, a moved
attribute, `std140`) is said once on the console, under the name of the call.

## Texture swizzle

A program costs nothing until it draws with a swizzled texture. Then it is linked again with each sample of a float
sampler uniform passed through its swizzle; uniform values and locations are kept. A sampler handed to a function of
the shader keeps its own order.

## Desktop OpenGL

`libs/gl4es.sh` builds `libGL.a`: gl4es 1.1.6 over these libraries, with their EGL. It carries OpenGL 2.1
(immediate mode, display lists, the matrix stack, fixed lighting, GLSL 1.20) and says so; a context of 3.0 or later,
or a core profile, is refused with `EGL_BAD_MATCH`. Link it before any other GL library. `tests/gl/desktop.sh`
compares the gears of glxgears, client arrays, a BGRA texture and a GLSL 1.20 shader with Mesa: all equal (the gears
differ in 9 bytes of 16384).

## Programs

| Program | Here | Linux (llvmpipe), same machine |
|---|---|---|
| es2gears_wayland, 800x600 tab | 50 to 56 frames a second | 38 (its own 300x300 window) |
| glmark2-es2-wayland, five scenes (build, texture, shading, bump, effect2d), 800x600 | 44 to 60 frames a second, score 50 | score 183 |
| the same, three scenes (build, shading, effect2d), a quieter machine | 102 to 112 frames a second, score 105; the decoder is busy 0.1 ms a frame | - |

Looking for errors at a swap waits for the card: with it, the decoder was busy 15 ms a frame and the score 55, so a swap
looks only for a program that asks for errors in a running frame. Both sides draw in software on a busy machine. glmark2 swaps with no vsync, and here that is bounded by what is
shown (below), so its score counts display frames; with no bound it scored 500 and the canvas could stay blank. es2gears is built by `tests/gl/gears.sh` over `eglut-lite.c`, glmark2 by `libs/glmark2.sh` (kind `eh`; its
`dlopen` of the libraries is `tests/gl/dlshim.c`).
