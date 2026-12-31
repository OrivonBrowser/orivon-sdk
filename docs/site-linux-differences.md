# Linux programs: differences and limits

For a developer of a [Linux program](site-linux.md) who wants to know what behaves unlike Linux in a tab and how much of anything there is.

What each library lacks is in [Linux programs: libraries](site-linux-libraries.md).

## What works, what differs, what does not run

| Area | Works | Differs from Linux | Does not run |
|---|---|---|---|
| Windows | Windows, popups, menus, title bar with minimize, maximize and close, move, resize, fractional scale | No task bar: minimized windows are a row at the bottom. A window that opens while another has the keyboard waits, marked `[new]`. The program's first window fills the tab, whatever size it asks for, unless it cannot be resized. No keyboard shortcuts inhibitor and no `xdg_foreign`: GTK says `Server is missing xdg_foreign support` when it asks the portal for a dialog, which opens all the same | |
| Keys and pointer | The person's layout, dead keys, input methods, wheel, touch, pointer lock, gamepads | The browser keeps Ctrl/Cmd+W, T and N, Ctrl+Tab, F12 and system keys. A second mouse button let go outside the page is heard when the pointer is back. A character Chromium does not name to a page types nothing: the per mille sign of a Greek layout (Shift+AltGr+5) | Programs that open `/dev` or udev for other devices |
| Clipboard and files | Copy and paste, drag and drop, the file chooser over D-Bus | A file the person picks or drops is under `/orivon/picked`; the program sees no other folder. What the site ships cannot be written or removed (`Permission denied`): a program that saves over a document it came with saves it under another name. Opening or looking at a file costs about a millisecond, not microseconds: a file view that looks at each file (Qt's own dialog on 300 files) is complete after a second or two. A browser lets a page write plain text, HTML and PNG alone: a copy of no such kind (a list of files, a type of the program's own) empties the clipboard outside | Dragging out of the page, or between an X11 program and a Wayland one |
| Programs and processes | Threads, `fork`, `exec` of the small shell and tools, several programs on one display | `long double` has 128 bits, worked out in software: about fifteen times slower than `double`, where x86 has 80 bits in hardware, so a program that calculates with it (XaoS) draws in seconds what took less than one. At most 4 GB of memory (3 GB where it can fork); a hidden tab gets no frames | systemd, CUPS and other daemons; DRM; a closed Linux binary |

## The graphics card

Windows are shown with WebGL2: a browser without it (a computer whose card it refuses) shows no program, also none
that draws in memory, and the console says so. A Vulkan program needs WebGPU, which the person is asked about once.

| Bound, a page | Past it |
|---|---|
| 16 processes drawing at once, and 16 WebGL contexts together | `eglInitialize` or `eglCreateContext` fails |
| 4 share groups a process | The next context joins the objects of an earlier one, said once on the console |
| 2 GiB of OpenGL images and buffers a process | `GL_OUT_OF_MEMORY`, and freeing makes room again |

A graphics process that dies (a driver's reset) is told as on Linux, `EGL_CONTEXT_LOST` and `VK_ERROR_DEVICE_LOST`, and
a program started again draws. A browser that has lost it several times stops giving WebGL2 until it is started again.
Orivon after 0.2.2 gives it back two minutes later at the most, when the page is loaded again, unless it was lost five times in a minute or twenty times in an hour.

## Files and limits

The files the build installs under `share/` travel with the site, and the folder `linux.files` names beside them (name a folder inside `program/share` to ship that part alone); small ones in packs of up to 8 MiB. A site holds 4096 files (4094 of them the program's: the manifest is one of the rest), a manifest of 278,400 bytes, and any size in all; the build says what yours uses and stops past a limit. A data file of more than 8 MiB travels in pieces, so it may be of any size too. An Orivon up to 0.2.0 runs a site past 512 MiB from the network each time and keeps nothing of it.

An X toolkit program's app-defaults, without which an Athena or Motif program may open blank, travel where its install puts them in `pkg-config --variable=appdefaultdir xt`; name the folder to the program with `"env": {"XAPPLRESDIR": "/orivon/app/share/X11/app-defaults"}` in the `linux` block.
