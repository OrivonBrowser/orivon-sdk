# Qt 6.8 for the C library

What the Qt recipes (`../qtbase.sh`, `qtshadertools.sh`, `qtdeclarative.sh`, `qtsvg.sh`, `qtimageformats.sh`, `qtwayland.sh`) share. Kind `eh`: C++ exceptions, no `fork()`.

Nobody needs to build Qt twice: `W=<folder> tools/deps.sh get qt` puts both installations and all they link to into
`$W/deps` (`eh/` and `qt-host/`), and the recipes and `programs/` find them there. `tools/deps.sh put qt` packs them anew;
`tools/relocate.py` takes the paths of the machine out. To build it:

Order, after `scripts/env.sh` of the C library is sourced and `SHIM` names the host:

1. This computer (the reference, and the host tools): `qtbase.sh linux`, then `qtshadertools.sh`, `qtsvg.sh`, `qtwayland.sh`, `qtdeclarative.sh`, each with `linux`.
2. In `$ORIVON_DEPS/eh` (default `$W/deps/eh`), already installed: zlib, libpng, FreeType, expat, fontconfig, xkbcommon, libwayland, D-Bus, and EGL and OpenGL ES from `gpu/gl/build.sh`. Hunspell for FeatherPad: `hunspell.sh wasm`.
3. With the C library: `qtbase.sh wasm`, then `qtshadertools.sh`, `qtsvg.sh`, `qtimageformats.sh`, `qtwayland.sh`, `qtdeclarative.sh`, each with `wasm`.

| File | What it is |
|---|---|
| `linux-orivon-clang/` | The mkspec: Linux's, with the C library's compiler and without the `*64` names |
| `fold-plugins.sh` | Puts the Wayland shell, decoration and EGL plugins into the platform plugin, so that a program whose CMake names only Qt's GUI modules opens a window |
| `nofork.c` | `fork()` inside libdbus only: fails with `ENOSYS` |
| `tests.sh` | qtbase's own tests against both installations |
| `fpe.cmake` | Turns on the floating point exception tests of `tst_qpainter` where the C library is not glibc |

A program is configured with the toolchain file that `cross_toolchain` of `../qt-common.sh` writes, `QT_HOST_PATH` naming the reference installation and `CMAKE_PREFIX_PATH` the prefix. What differs for a program: `dlopen()` fails, `QProcess` starts programs with `posix_spawn()` (a child process modifier is refused), and QML runs in the interpreter.

`tests/qt/programs.sh` builds the widgets gallery, the Qt Quick Controls gallery, two Qt Quick scenes and FeatherPad on both sides and compares their pictures, offscreen and under `tests/qt/wayland/shot-compositor.c` (`tests/qt/wayland/build.sh` first).
