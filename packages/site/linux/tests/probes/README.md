# Probes

Small programs, built from source with the released kit and library sets as a developer would, that judge one part of the
Linux display each. A check is one line, `ok <id>` or `not ok <id> <what was seen>`. Unit tests of the sources are the
folders beside this one; `../orivon` holds the specs.

| Folder | What it judges | Command |
|---|---|---|
| `cli` | `orivon-sdk linux`: settings, projects, its own page | `all.sh cli` |
| `core` | The surface protocols, event by event, beside Weston | `core/run.sh build <out>`, `core/run.sh linux <out> <name>` |
| `data` | Clipboard, drag and drop, the person's files | `all.sh data`; its `obs` lines are compared by eye |
| `display` | The window manager, endless output, broken requests | `all.sh display` |
| `gestures` | Fingers, an input method, dead keys and a drag between two windows, in a GTK 3 or 4 program (`hands.c`) | `run-one.sh gestures/hands.mjs <hands.wasm> <out>` |
| `gpulife` | The graphics card: the question, a lost device, resize, split view | `all.sh gpulife` |
| `gtk3` | GTK 3's demos, widget factory and test suite | `gtk3/demos.sh`, `gtk3/suite.sh`, then the `.py` runners; `gtk3/suite-tools.sh` builds GTK's own command-line tools and their checks |
| `gtk3/tab` | GTK 3 in a tab: child windows, drag and drop, keys, a GtkGLArea | `all.sh gtk3/tab` |
| `gtk3/loading` | GTK finding a program's own types, asking for an EGL device | `gtk3/loading/run.sh <out>` (sets `gl` with libGL, `gtk3`, `gtk4`) |
| `gtk4` | GTK 4's demos and test suites | `gtk4/README.md` |
| `hostile` | Floods, limits, programs that are killed or fork without end | `all.sh hostile` |
| `input` | Pointer, keyboard, touch, game pads, input methods | `input/build.sh`, then `run-one.sh input/<name>.mjs ...` |
| `libs` | The libraries of the sets beside Linux's | `all.sh libs`; `libs/suites/` their own test suites |
| `libs/recipes` | What the recipes of the libraries must build | `libs/recipes/build.sh <out> <prefix>` |
| `life` | A program's life in a tab: leaving, closing, notifications | `life/programs.sh`, `life/run.mjs <browser checkout>` |
| `opengl/desktop` | OpenGL 1.0 to 2.1 beside Mesa | `all.sh opengl/desktop` |
| `opengl/es` | OpenGL ES 2 and 3 and EGL beside Mesa; `deqp/` the conformance suite | `all.sh opengl/es` |
| `opengl/arb` | Assembly programs, the converter alone under the address sanitizer of this computer | `opengl/arb/run.sh <gl4es source>` |
| `opengl/glsl` | GLSL turned into ESSL, case by case | `all.sh opengl/glsl` |
| `opengl/loaders` | How programs find OpenGL: `dlopen`, glad, GLFW | `all.sh opengl/loaders` (needs `glad`) |
| `opengl/webgl-differences` | Where WebGL 2 differs from OpenGL ES: buffers, feedback, queries | `all.sh opengl/webgl-differences` |
| `programs` | Released programs built and used: `desk/` in a tab, `builds/` how they are built | each script's header |
| `prompt` | How long a shell takes to say its first word, a thousand times over | `prompt/run.sh <out> [rounds]` |
| `qtquick`, `qtwidgets` | Qt Quick's types and examples; Qt Widgets and qtbase's tests | the scripts' headers, `qtquick/README.md` |
| `sdl` | SDL 2 and 3, call by call | `sdl/build.sh`, `sdl/run-linux.sh`, `sdl/run-tab.sh` |
| `session` | The session bus and the portal | `all.sh session` |
| `sets` | The library sets: what each archive holds, programs built from them | `all.sh sets/fork`; `sets/eh/run.sh`, `sets/sdl3/run.sh`, the headers in `sets/` |
| `shell` | Windows, popups, decorations, positioners | `all.sh shell` |
| `sound` | PulseAudio and ALSA calls and what is heard | `all.sh sound` (needs a PulseAudio with a null sink) |
| `vulkan/api` | Vulkan's objects, formats and synchronisation; `cts.sh` the conformance suite | `vulkan/api/build.sh <out>` |
| `vulkan/draw` | Pipelines, passes, images, samplers | `all.sh vulkan/draw` |
| `vulkan/limits` | The display's bounds, draws that would cost the device | `vulkan/limits/run.sh <out>` (needs a built translator) |
| `vulkan/programs` | vkcube, Sascha Willems' samples, SDL, ImGui, vkQuake | the script of each |
| `vulkan/shaders` | SPIR-V translated, shader by shader | `vulkan/shaders/run.sh <out>` |
| `x11apps` | The X libraries and toolkits of the `x11` set | the script of each |
| `x11core` | The X window manager: windows, selections, drag and drop, keyboard | `all.sh x11core` |

## Running

```bash
export ORIVON=<browser checkout, built by scripts/build/build-e2e.mjs>
export ORIVON_LINUX_CACHE=<the kit and the sets; the default cache of orivon-sdk when unset>
./all.sh display x11core        # those folders; no argument: every folder that runs by itself
OUT=<folder> JOBS=2 ./all.sh    # where to work, how many side by side
```

`all.sh` prints a line a folder (checks that passed and failed, exit status, seconds, the log) and ends with a status other
than 0 when any failed. A folder's script can be run alone with the arguments in its header; one that uses the kit's
compilers wants `eval "$(orivon-sdk linux env)"` first.

Every tab is opened by `run-one.sh`, which takes the arguments of `../orivon/open.mjs` (or a `.mjs` script that drives a
tab) and gives it a display, a session bus and a time limit (`OTIME`, seconds). Chromium does not run as root: as root, set
`PROBE_USER` to an ordinary user. One program by hand:

```bash
./run-one.sh <program.wasm> --script steps.json --size 800x600 --out <folder>
```

## How Linux's side is made

The same source is built for this computer and run there, and its output is the expectation: under
`weston --backend=headless` for Wayland, Xvfb for X, Mesa's llvmpipe and lavapipe for OpenGL and Vulkan, `dbus-run-session`
for the bus, PulseAudio with a null sink for sound. Where Weston lacks a protocol, the protocol's own text is the judge.

## How long it takes

A folder takes one to twenty minutes, most of it linking and then one browser start a program. On a busy machine of 4 cores:
`display` 1, `shell` 2, `session` and `data` 6, `x11core` 17. All that `all.sh` runs takes more than an hour with `JOBS=1`.
The test suites (`gtk3`, `gtk4`, `qtwidgets`, `vulkan/api/cts.sh`, `opengl/es/deqp`) take hours and need their sources.
