# Vulkan

`gpu/vk/` is the library a program is linked with (`libvulkan.a`), `src/display/vk/` carries it out on the browser's WebGPU in the program's decoder Worker, and `gpu/vk/naga/` turns SPIR-V into WGSL. It is Vulkan 1.1 as far as WebGPU carries it: what WebGPU cannot do is not offered. A program that asks for a later version is let in, as any 1.1 driver lets it, and the console says which version it asked for. A site with no adapter gets no physical device and one line that says why. Where the host asks a person first, the display is handed a promise of the answer (`gpuSockets`), and a program's first call waits for it, two minutes at most.

## Loading it

The driver is linked into the program; there is no `libvulkan.so.1` to load. A program that opens it at run time, as SDL, GLFW, volk and `vulkan.hpp` do, is answered with the linked driver when it is linked with the flags `pkg-config --libs vulkan` gives (`-lvulkan` and three `--wrap` flags, `gpu/vk/opened.c`). A build that names the library alone, as CMake's `find_package(Vulkan)` does, has to add them: `-Wl,--wrap=dlopen,--wrap=dlsym,--wrap=dlclose,-u,dlclose`. An extension asked for and not offered is named on the console.

## Which card

A computer with two graphics cards can answer `requestAdapter()` with the one the browser does not compose on, which answers for everything and loses its device at the first frame. An adapter therefore counts only once a frame got through (`src/display/vk/choose.ts`): a 64 pixel canvas of its device is cleared, handed over with `transferToImageBitmap`, taken by the WebGL2 context that composes, its colour read back, and the device not lost afterwards.

- The browser's default is tried first, then `low-power`, then `high-performance`. The device a frame was tried with is the program's first one.
- The card that held is kept for the page and the next visit (IndexedDB, `orivon-vk-cards`), and then nothing is tried: a program waits no longer than before. All are tried again where the kept preference answers with another card, no device can be made, or a device is lost.
- A browser whose graphics process is starting, or starting over, has no adapter for a moment: it is asked again after 0.25, 1 and 3 s before the program is told there is none (`src/display/again.ts`). A person's refusal is not asked again.
- A program sees one physical device, or two where both hold, the card of its own marked discrete. Two cards that describe themselves alike are one. It can hold devices on one card at a time.
- With no card that holds there is no physical device, and one line says what each did.

The first time, the answer waits for the frame: about 100 ms on SwiftShader, of which 70 are the first time the composing context takes a WebGPU picture, which the first shown frame would pay otherwise; a later visit answers in 25 ms with the Worker's start (`node tests/vk/probe/run.mjs`).

The translator tells its version and the decoder refuses a `naga.wasm` of another one (`TRANSLATOR_VERSION`): build both from the same sources.

## What a frame costs

A frame that draws, submits, waits for a fence and presents makes no call to the display: nothing in it waits for an answer.

- `vkQueueSubmit` sends one record. The display counts finished submits in a word of the ring, and fences, idle waits and query results are read from that word. A wait sleeps on it.
- Only the storage buffers a shader stores to are read back after a submit, found in its SPIR-V; one it only reads need not be declared `readonly`. A buffer handed to a function counts as stored to.
- A submit sends only the bytes its commands read: the ranges of bound sets, index and vertex buffers, copies and indirect draws. Ranges over 1 KiB are compared in 256-byte units with what was sent last; a buffer found wholly rewritten three times running is sent without looking for the next 30 submits.
- An indexed draw reads the vertices between its smallest and largest index, which the driver looks for in the program's mapped index buffer and keeps until that buffer changes. Indices the card writes leave the whole buffer in reach.
- A buffer copied to an image is read from the program's memory by the display, with no copy of its own on the way.
- The program may be eight submits ahead of the card.

Because a submit is not answered, the display reads the command buffers and the named bytes after `vkQueueSubmit` has returned, and until the submit is done. Vulkan asks a program to leave both alone that long. A submit the card refuses is said on the console and turns every later wait into `VK_ERROR_DEVICE_LOST`.

Measured with `tests/vk/big.c` (a mapped buffer of 64 MiB, 4 KiB changed a frame, one frame in flight) in headless Chromium on SwiftShader, on a loaded 4-core machine:

| | Sending every mapped buffer whole, two calls a frame | Now | Linux, lavapipe |
|---|---|---|---|
| Non-indexed draw | 28.5 ms | 3.2 to 3.6 ms | 0.6 to 1.1 ms |
| Indexed draw of 3000 vertices of it | 30.7 ms | 3.0 ms (3.1 without indices on the same run) | 0.5 to 1.6 ms |

`tests/vk/cube.c` (two textured cubes, a fence waited for each frame) takes about 3.7 ms a frame from start to end.

## Offered

| What | How |
|---|---|
| Render passes with subpasses, render areas smaller than the framebuffer | A WebGPU pass a subpass; a partial area loads, clears by drawing and scissors. A resolve attachment is still resolved whole |
| Input attachments | Read as textures at the fragment's place; not one that is also written in the same subpass |
| Descriptor sets, update templates, copies | Bind groups |
| Clip distances | Where the card has WebGPU's `clip-distances` |
| Inputs and outputs that are arrays, matrices or structs | A variable a location, gathered and spread at the entry point |
| Arrays of descriptors | A binding an element. An array of images or samplers indexed by a value the shader works out is read at every element and the named one selected; the dynamic-indexing features are not offered |
| Secondary command buffers, inside a render pass too | Copied into the primary as it is recorded |
| Buffer copies from or to offsets that are not multiples of 4 | A compute shader moves the bytes, up to 16 MiB a region |
| `OpSpecConstantOp` on integers and booleans; a barrier under an `if` | Worked out before the shader is translated; the condition goes through `workgroupUniformLoad` |
| Push constants (128 bytes), specialization constants, block member offsets | |
| Triangle fans | Through an index buffer. Not indirect |
| One buffer written as storage and read through another binding by the same dispatch or draw | The bytes read are copied just before it; a draw ends its render pass for the copy and goes on in another. A draw that writes a buffer read earlier in its pass, or reads one written, goes into a pass of its own too. A storage buffer no shader writes is bound read-only, `readonly` or not. An indirect draw whose shaders write its arguments reads a copy. Left out and said once, because WebGPU refuses them: two writable bindings over the same bytes or image level; a draw or a dispatch that reads an image level it writes; a draw that reads or stores into an attachment its pass writes, or writes a buffer it fetches vertices or indices from; an image view of another shape than the shader reads. More than 16 MiB copied this way is said once, as slow |
| Several storage blocks at one binding, each an array of 32-bit numbers or vectors (Slang's `ByteAddressBuffer`) | One array of unsigned integers for all. Where a block holds a struct or a matrix, or an atomic or a call takes a place in it, the pipeline is refused by name |
| A shader block longer than what is left of its buffer | The dispatch or draw runs on a copy with zeros past the bytes bound, and what it wrote inside the buffer is copied back; a draw ends its render pass for that |
| `vkCmdSetEvent`, `vkCmdResetEvent` | The program reads the event so once the submit is done. `vkCmdWaitEvents` waiting for the host to set one is not carried |
| A depth attachment read while it is tested against (the read-only layout); a slice of a 3D image as an attachment | A read-only attachment of the pass; the depth slice of a 3D view |
| `vkCmdBlitImage` of a 3D image that scales or mirrors | A draw a slice, each reading the source where its middle falls |
| A copy of a part of a depth or stencil image | WebGPU copies the whole alone: it goes through a buffer |
| A copy of a part of a multisampled image | Left out and said once: WebGPU copies one whole alone |
| Shaders: matrices row by row, std140 and std430 blocks, `switch` that falls through, `isnan`, carries, `modf`, `frexp`, `texture()` of an integer texture (the first level, or a level given as a number, which is held to the edge whatever the address mode says), a texture and a sampler at one binding (HLSL), optimised SPIR-V, relaxed block layout, mixed signed and unsigned integer instructions, coherent buffers, shared memory used atomically, constants that are infinite or no number | Rewritten for naga (`gpu/vk/naga/src`); `tests/probes/vulkan/shaders` compares them with Linux |
| A vertex shader and a fragment shader that say otherwise how a value is interpolated; variables that share a location (`component`); an integer output of another signedness than its attachment; an output declared with a value, or of fewer components than its attachment | The vertex shader is told what the fragment shader says; the variables are put into one; the integers are cast; the value is stored as the shader begins; the missing components are 0, and 1 for alpha |
| `layout(early_fragment_tests)` | WebGPU tests after the shader. One that stores first looks at a copy of the pass's depth and stencil and gives up what fails them; the copy ends the pass, and is made again after a draw that may change them. One that discards is followed by the same draw with the tests alone. The depth it writes counts for nothing. Two triangles of one draw that cover one another both count as in front of what was there before. With several samples, a depth bias or faces of different stencil tests, the shader stores for what fails too, and that is said once |
| A storage image whose view has another format than the shader declares | Read and written as the view has it, where both hold the same kind of numbers. Otherwise, and for a texture that holds another kind of numbers or of samples than the shader reads, the draw or dispatch is left out and said |
| Subgroup operations, in compute and fragment shaders | Where the card has WebGPU's `subgroups`, else `supportedStages` is 0. All but the clustered ones, which are refused by name. On a card with subgroups of several sizes `subgroupSize` is the largest, and `gl_SubgroupSize` in a shader the real one. Running minima, maxima and bitwise operations take a turn an invocation. `subgroupBarrier` is an operation of the whole subgroup: WGSL has a barrier for the workgroup alone |
| `gl_PointSize`, `gl_PointCoord` | A WebGPU point is one pixel: the size is dropped, the coordinate is the middle |
| A framebuffer of several layers, or an attachment view of several | Every layer of the framebuffer is cleared; the first alone is drawn to: there is no geometry shader to choose another |
| A resolve attachment of an integer or 32-bit float format | Not written, and said once: WebGPU resolves float samples alone |
| A vertex stride that is no multiple of 4 | The pipeline is refused and said: WebGPU has none |
| Occlusion queries | 0 or not 0 (`occlusionQueryPrecise` is off). One begun outside a render pass counts every pass until its end. Queries of two pools in one render pass end the pass between them |
| Alpha to coverage | With four samples. Where the render pass has no colour attachment at location 0, one that is thrown away stands in. With one sample, or a first attachment with no alpha, every covered sample is drawn, and that is said once |
| Very many indirect draws | Past 4,194,304 in one submit the rest are left out and said |
| Bytes of mapped memory a submit does not write | What the program writes there while the submit runs stays, up to the very byte |
| `vkCmdResolveImage`, `vkCmdBlitImage`, copies, fills, clears | A resolve of part of an image: float formats only |
| Image view swizzles | Written into the shader; not through a function's parameter; a gather takes the swizzle |
| Sampling a depth image without comparison | The view is bound as unfilterable and its sampler as nearest |
| Depth bias, its clamp and stencil masks set by commands | A pipeline variant each. One stencil mask for both faces |
| Uniform texel buffers | A texture 4096 texels wide, filled from the buffer in each submit that binds it: what the same submit writes to the buffer is not seen. `textureSize` reads the length from a row more, below the texels |
| Linear images | 2D, one level, one layer, one sample, plain colour. A texture with a buffer beside it in the program's memory, rows 256 bytes apart as `vkGetImageSubresourceLayout` says; a submit that reaches the image copies the buffer in first where the program changed it, and back after where the commands wrote it. Not as a storage image |
| A render pass with no attachment | Drawn to a depth image of the area's size that nobody reads |
| `VK_FORMAT_S8_UINT` | A 24-bit depth and stencil texture whose depth nobody reads, so a shader may write depth |
| A blend by the constant's alpha on colour | The alpha is set as WebGPU's one constant. A pipeline that asks for the constant colour as well is said once and reads the colour |
| `VK_KHR_swapchain`, `VK_KHR_wayland_surface`, `VK_KHR_maintenance1` | A presented frame is one texture copy, named to the Wayland server by its token |

24-bit depth (`X8_D24_UNORM_PACK32`, and `D24_UNORM_S8_UINT` where the card has `depth32float-stencil8`) is not offered: WebGPU cannot copy it to a buffer. Programs take the 32-bit float formats. A fragment shader that writes depth in a pass with no depth attachment is refused by the card and said once.

`VK_KHR_portability_subset` says of its features: `imageViewFormatSwizzle`, `mutableComparisonSamplers` and `triangleFans` are there, the rest are not.

## Not offered

| What | Why |
|---|---|
| `VK_KHR_dynamic_rendering` | It depends on `VK_KHR_depth_stencil_resolve`, which must resolve stencil, and WebGPU cannot |
| Geometry and tessellation shaders, multiview | Not in WebGPU |
| Timestamp and pipeline statistics queries | Not written |
| Storage texel buffers, YCbCr, sparse memory, linear images with levels, layers, depth or compression | Not written or not in WebGPU |
| Aliased memory: two buffers or images bound to the same bytes | Each is a resource of its own on the card, so neither sees what is written to the other. Said once: `memory aliasing` |
| Line and point fill modes, wide lines, depth bounds, logic operations, cull distances | Not in WebGPU |
| `unnormalizedCoordinates` | WebGPU has no sampler by texels. The sampler is made, for `texelFetch` reads through none; a draw or dispatch that samples through it is left out and said |
| `CLAMP_TO_BORDER`, `MIRROR_CLAMP_TO_EDGE`, `mipLodBias` | Not in WebGPU: the edge texel is read where the border or the mirrored half would be, and the bias is left out. Each is said once |
| Dual source blending (`VK_BLEND_FACTOR_SRC1_*`) | Not written; a pipeline that asks for it is refused |
| A stencil reference or mask of its own for each face, where both faces read it | WebGPU has one of each. Where one face alone reads a value, that face's is used |
| Arrays of buffers, or of storage images that are written, indexed by a variable | WebGPU has no binding arrays |
| `gl_BaseVertex` and `gl_BaseInstance` (Direct3D's `SV_VertexID` and `SV_InstanceID` compile to them) | Read as 0. A direct draw that starts past the first vertex or instance with such a shader is left out; an indirect one is drawn and said |
| In a shader: atomics on a storage image or on one component of a vector, `textureQueryLod`, `gl_HelperInvocation`, `interpolateAtCentroid` and its like | WGSL has no word for them; the pipeline is refused by that name |
| `textureLod` or `textureGrad` of a shadow sampler | WebGPU compares at the first level only: that level is read, said once on the console. The bias of `texture()` with one is left out, and said |
| 8-, 16- and 64-bit numbers in a shader, Direct3D block packing (`-fvk-use-dx-layout`), `gl_ViewIndex` | The pipeline is refused by that name |
| 24-bit depth, where the card has 32-bit float depth with stencil | Its bytes cannot be read back |
| A pipeline drawn in a render pass it was not made for, where more than the colour formats differ | WebGPU asks for the very attachments: the draw is left out and said. Where the colour formats alone differ the pipeline is made again for them, as Linux's drivers draw it |
| A storage image read and written in one shader, of another format than the 32-bit ones | Not in WebGPU: the pipeline is refused. One used one way only is bound that way, whatever it declares |

WebGPU also gives less than 1.1's smallest value of some limits, and the limit reports what there is: 8 vertex bindings, no
sampler LOD bias, one framebuffer layer, and as many descriptors a set as a stage has (with 42 resources a stage on
SwiftShader).

The display holds 2 GiB of buffers, images and shaders and 16384 pipelines: past that a creation answers
`VK_ERROR_OUT_OF_DEVICE_MEMORY`. A browser that lost its graphics process several times in a few minutes gives no WebGL2
until it is started again; the page says so.

Each says so once on the console, by the name a developer knows it by.

A Rust program reaches Vulkan through `ash`. `wgpu` does not: it takes every 32-bit WebAssembly target for a web page and builds
its WebGPU part, which asks for `wasm-bindgen`.

## Tests

`tests/vk/build.sh <out>` then `node tests/vk/run.mjs <out>`: the same C programs on Linux's lavapipe and in a tab, through a stand-in for the program host and the Wayland server. `triangle`, `cube`, `compute`, `features`, `more` (eleven pictures: the rows of the first table that are new), `indexed` (seven pictures: vertices that only the indices lead to), a computer with two cards of which one loses its device at the first frame and one with two that both draw, `window`, `gaps` (linear images, a pass with no attachment, stencil alone under a shader that writes depth, a blend by the constant's alpha), and a run with no adapter. Text must be equal and fewer than 1% of pixels may differ by more than 8 levels. `tests/hostile/vulkan.test.ts` writes what it likes into the ring. `tests/vk/native.sh` builds the driver for this machine and checks what a submit names, when it counts as done, and that a window can go while the display holds its frame.

## Real programs

| Program | State |
|---|---|
| vkcube (Vulkan-Tools v1.3.250), source unchanged | Draws and spins in a tab, through the program host's socket and the Wayland server: 14 frames a second at 500 by 500 on SwiftShader with a load of 10 |
| Sascha Willems' samples, source unchanged, built as C++ with exceptions: `triangle`, `pipelines`, `descriptorsets`, `dynamicuniformbuffer`, `pushconstants`, `specializationconstants`, `texture`, `texturearray`, `texturecubemap` | All nine draw in a tab the scene Linux draws under Weston. `triangle` is the same picture; the still parts of the others differ by under 0.04% of pixels, the cube map by 1.2% along its faces' edges; four animate from random values and were compared by eye |
| `pipelines` | Two of its three views: `fillModeNonSolid` is not offered, and the sample says so |
| Sascha Willems' other samples that ask for Vulkan 1.0 or 1.1 and core features | 53 do in a tab what they do on Linux, two of them without a window (WebGPU points are one pixel: `particlesystem`, `computenbody` and `computeparticles` are dimmer). `computeshader`, `debugutils` and `texturemipmapgen` draw as well. `computecullandlod` (262144 indirect draws, one at a time) draws what Linux draws; on SwiftShader it and `indirectdraw` take seconds a frame. Those that need geometry or tessellation shaders, ray tracing or later extensions say so and end |
| `trianglevulkan13` | Ends by itself and says why: it asks for a Vulkan 1.3 device, this is 1.1 (`Selected GPU does not support Vulkan 1.3`) |
| vkQuake 1.32.3.1 (`programs/vkquake.sh`), source unchanged, with LibreQuake | `+map start` in a tab draws the level, weapon and status bar as Linux does under Weston. On SwiftShader at 800 by 600: 9 frames a second with a load of about 8, and 3 with a load of 18, when a frame took 39 ms of wall time in the display Worker (Linux on lavapipe at 640 by 480 draws about 30 a second on the same machine). Saved games are kept from visit to visit |
| GLFW 3.4's `triangle-vulkan`, unmodified | Draws in a tab. GLFW opens the Wayland libraries by name, which `libEGL` answers: it is linked with `-lEGL` as well as `-lvulkan` |
| SDL 3.2.24's `testgpu_simple_clear` and `testgpu_spinning_cube` (`libs/sdl3.sh`), source unchanged | Both run in a tab; the cube draws and spins as on Linux |
| SDL 3.2.24's render suite (`testautomation --filter Render`), `vulkan` and `gpu` renderers | 13 of 13 pass in a tab with each |
| GTK 4.16.12's Vulkan renderer (`GTK_VULKAN=enabled libs/gtk4.sh wasm`, `GSK_RENDERER=vulkan`) | gtk4-demo draws and takes clicks in a tab, through SwiftShader |

## Conformance

`dEQP-VK` (VK-GL-CTS 6343a79c) builds for a tab: `tests/vk/cts/build.sh <folder>`, then `cases.py` for the case lists and `tab.mjs <deqp-vk> <list> <out> --data <data/vulkan>`. Only the groups measured are built (`reduce.py`); the tests are unchanged. `wasi.patch` takes out what a tab has not: a library to load, `fork`, the DMA heap.

| Cases | Run | In a tab before: passed / failed / not supported | Now | Linux, lavapipe |
|---|---|---|---|---|
| `api.smoke` | 8 | 8 / 0 / 0 | 8 / 0 / 0 | 8 / 0 / 0 |
| `api.info` | 10496 | 5718 / 39 / 4739 | 5726 / 31 / 4739 | 6346 / 0 / 4150 |
| `draw.renderpass.simple_draw` | 4 | 0 / 4 / 0 | 4 / 0 / 0 | 4 / 0 / 0 |
| `renderpasses.renderpass1.suballocation.simple` | 9, one a run | 1 / 8 / 0 | 5 / 0 / 4 | 9 / 0 / 0 |
| `pipeline.monolithic.blend`: every 40th of `format`, every 400th of `dual_source`, the rest whole | 168 | 32 / 6 / 130 | 38 / 0 / 130 | 109 / 0 / 59 |
| `memory.mapping`, every 20th | 224 | 144 / 71 / 9 | 215 / 0 / 9 | 224 / 0 / 0 |

What is left:

- **`api.info`, 31**: features Vulkan makes mandatory that WebGPU does not have: storage texel buffers (18), the 16-bit packed formats `r5g6b5`, `a1r5g5b5` and `b4g4r4a4` (3), atomics on `r32` storage images (2), and 4 samples of the 32-bit integer and two- and four-channel 32-bit formats (8). None of them is claimed.
- **`memory.pipeline_barrier`**, 184 cases: 80 pass, 80 not supported, 24 fail. Twelve of these have a vertex stride of 2, the other twelve a storage texel buffer: WebGPU has neither, and both are said by name.
- **Render passes, 4 not supported**: the cases with depth use 24-bit depth, which is not offered.
