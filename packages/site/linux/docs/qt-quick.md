# Qt Quick in a tab

Qt Quick draws through the scene graph. OpenGL ES, over the library of `gpu/gl/`, is the default, as on Linux;
`QT_QUICK_BACKEND=software` paints into shared memory instead. Both give the picture of the same program on Linux under
Weston, but for the pointer.

## What it asks of a card

WebGL2, which the display needs anyway, and no extension of it. There is no card in the measures below: headless
Chromium draws WebGL with SwiftShader.

A window is an OpenGL context of its own. A browser keeps four WebGL contexts for one program, so from the fifth
context that shares nothing on, a context shares the objects of an earlier one (said once on the console) and the
program goes on: every object name is the program's own, so no two contexts meet on one. A page's programs have
sixteen WebGL contexts together (`PAGE.contexts`).

## ShaderEffect and other modules

`find_package(Qt6 COMPONENTS ShaderTools)` and `qt_add_shaders` work as on Linux: the shaders are compiled on the
computer that builds, and nothing of Qt Shader Tools is linked into the program.

The set has no plugin for WebP pictures. The Imagine style's `BusyIndicator` and indeterminate `ProgressBar` are
animated WebP files, so they draw nothing and print `Error Reading Animated Image File`; the other styles have both.
A program's own `.webp` picture does not load either.

Qt is built without Vulkan: a program started with `QSG_RHI_BACKEND=vulkan` says so and ends.

## Measures

A site built by `orivon-sdk build` from `tests/qt/moving` (turning squares, 800 by 600), headless Chromium, 4 cores
that also ran other builds, `node tests/run/site.mjs <dist> --still 6`:

| Turning squares | software | OpenGL |
|---|---|---|
| 8 | 60 fps, 95 % of a core | 60 fps, 106 % |
| 150 | 17 to 29 fps, 113 % | 37 to 54 fps, 108 % |

First window, from the address to the picture, served from this computer: 2 to 4 s, software or OpenGL.

Against the same program on Linux (llvmpipe under Weston), in one run: the 150 squares came at 26 fps in software and
60 with OpenGL in the tab, and at 20 and 47 on Linux. OpenGL is the default because it keeps the rate where much moves.
A window standing still takes 1 to 2 % of a core.

| Program | Size | As on Linux |
|---|---|---|
| Qt Quick Controls gallery (qtdeclarative's example, unchanged) | 82 MB | the same but for the pointer |
| Pentobi 27.1, the board game (`programs/pentobi.sh`), unchanged | 94 MB | the same but for the pointer; the computer plays the same move |

