# What a program can reach, and what it cannot

A program runs in its site's sandbox. The display server, the sound server, the session bus and the graphics
decoders are code of the same site: they give a program nothing the site does not have. What they must hold is
the line between one program and the rest: a broken or hostile program may end its own connections, and no
more. Everything here bounds this library as it is built today.

## What a program reaches
- Its own windows, streams, bus connections and graphics contexts.
- What the person gives it: input while it has the focus, the clipboard when it is the one in use, files the
  person picks or drops.
- Through the session bus, which is one for the page as a Linux session's is for a person: the names, signals
  and calls of the other programs. `BecomeMonitor` shows a program everything on the bus, as `dbus-monitor`
  does. Do not run a program beside one that must not see its bus traffic.
- Through the sound server, as through PulseAudio: the list of clients and streams, and the volume and mute of
  the one output, which every program hears.

## What it cannot
- Read or draw another program's windows, or be given its input. Object ids are a connection's own.
- Set the clipboard or the selection without the focus or a press of its own. The same holds for a menu that grabs and
  for an activation token: without either, the menu is dismissed and the token does nothing. A page that has lost the
  focus has no program in front, and a press made before counts for 5 seconds more: enough to finish a copy, not to
  write over what the person copies elsewhere.
- Read what the person copied elsewhere before the person pastes it in the page. From then on every program that is
  given the focus is offered it, as on Linux.
- Make the display hold more than its share. A number a program says (a size, a count, a length) is checked
  before memory is taken or a loop is run for it.

## Limits
| Held for a program | At most |
|---|---|
| Programs, threads and shared memory of one started program and its children (the browser's own, raised by the manifest's `resources`) | 64, 512, 256 MiB |
| Wayland connections, objects | 64, 65536 (fewer of the costly kinds: `src/display/wire/limits.ts`) |
| Pixels its surfaces show | 128 million |
| Subsurfaces | 32 deep, 256 on one surface |
| Surfaces: rectangles a `wl_region` is made of; frame callbacks, or feedbacks, asked for and not yet committed | 256; 64 |
| Bus connections, match rules, bytes of messages still arriving | 64, 2048, 64 MiB |
| A bus message handed to another program | 8 MiB |
| OpenGL: WebGL contexts of one program, all its processes together (a browser keeps four in a Worker); of a page | 8; 16 |
| Processes that draw with OpenGL or Vulkan at once, each in a Worker of its own: of one program; of a page | 8; 16 |
| OpenGL: images and buffers on the card, of one program; of a page | 2 GiB; 4 GiB |
| Frames drawn that no commit has taken: pixels of one graphics connection; of all | 64 million; 192 million |
| Vulkan: connections of one program; memory of buffers, images and shaders (each connection) | 8; 2 GiB |
| Vulkan: rows, layers and KiB one submit may have copied or cleared piece by piece | 1048576 |
| A pipe: bytes a writer posts before the reader says it took them | 1 MiB |
| Sound, one program: connections, streams (32 a connection), bytes of rings | 32, 64, 64 MiB |
| Sound, all programs: connections, streams, bytes of rings | 128, 256, 256 MiB |
| Sound: drains waiting on a stream, bytes of a property list, samples kept for a recorder that does not read | 8, 64 KiB, 4 MiB a connection |
| Sound: the factor a sample or a volume can reach in the shared mix | 8 |

Past a limit the connection, or the request, is refused and the console says why.

A record stream that a program does not read keeps the newest samples and loses the oldest, as with a PulseAudio daemon:
the server asks the host what the program has read (`report` on its messages, answered by `drained`).

## Not bounded here
- A window wider or taller than the card's largest texture (8192 to 16384 pixels) is not drawn: the console says so. The
  program, and the X server, go on.
- A window that opens takes the keyboard only where nothing has it, or from its own program, or with a live activation
  token of the program that has it. Else it waits, named `[new]` in the row, until the person chooses it: stricter than
  Weston.
- A reset of the graphics process: the windows come back whole, read again from the programs' memory. A browser that
  lost the context several times in a short while gives the site none until the browser is started again: no window is
  drawn, and the page says so and what to do.
- Time on the graphics card: a shader or a draw can take as long as the browser lets it.
- The bus and the event streams have no flow control towards a program. One that does not read is closed by the
  host at 8 MiB unread, so a program that floods another with signals it subscribed to can end that
  connection, as on a Linux bus whose receiver is too slow.

## Proving it
`npm run test:linux -- hostile` sends each server random requests made from its own protocol, and the cases
above. `FUZZ_SEEDS=600` runs longer, and `FUZZ_FIRST` starts at another seed, so that a long run can be cut into parts. A seed
repeats a run exactly. `tests/probes/hostile/` runs the floods, and programs that are killed or fork without end, in a tab
beside programs whose windows and input must go on.
