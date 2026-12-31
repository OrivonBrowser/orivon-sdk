# src/page: the page's side of the display

| File | What it is |
|---|---|
| `display.ts` | `openDisplay`: the canvas, the one display Worker, each program's sockets and its end |
| `protocol.ts`, `worker.ts` | What page and Worker say; `serveDisplay(self, create)` is the Worker's whole entry |
| `input/` | Keys to evdev codes, the XKB keymap made from the layout and from what is typed, the hidden text field, pointer, wheel, touch |
| `input/gamepad.ts`, `gamepad-map.ts` | The browser's gamepads as `/dev/input/event0` to `3` and `js0` to `3` of each program: a pad of the `standard` mapping as an Xbox 360 one, with rumble. Read once a frame, only while a program has one open |
| `minimized.ts` | The row of titles of the windows put away, or waiting for the keyboard, each a button that brings its window back |
| `drop.ts` | What a drop brought: text, and files as the person's own where the browser hands out a handle, else copies kept in `/orivon/app/drop/<year-month-day>/` |
| `own-files.ts`, `own-folder.ts` | A file or folder of the person's as a path of the program: read when opened, saved over after the browser's question |
| `home.ts` | The folders of a desktop's home (`.config`, `.local/share`, `.cache`), made before the program where the home is kept |
| `clipboard.ts`, `chrome.ts`, `status.ts`, `size.ts` | Clipboard, title, cursor, fullscreen, links, what the person is told, the screen's density |
| `gpu-ask.ts` | The question for the graphics card, asked by the page at the first Vulkan program, once the display's Worker has an adapter or has asked for it for 4 s |
| `start.ts` | The page of a project with none of its own: it starts what `app.json` names |

Depends on `src/seams.ts` and, for sound, `src/sound/service.ts`. It never imports the display Worker's parts: the Worker's entry (`src/display/main.ts`) imports this folder's
`serveDisplay`, and gives it the server:

```ts
serveDisplay(self as unknown as WorkerScope, (canvas, page, size) => {
  const renderer = createRenderer(canvas)
  const server = new Server({ renderer, shell: page, clipboard: page.clipboard, report: (text) => { console.warn(text) } })
  return {
    connect: (path, port, program) => { if (path === PATHS.wayland) server.connect(port, program) /* PATHS.gpu: the decoders */ },
    ended: (program) => { server.ended(program) },
    input: (event) => { server.input(event) },
    resize: (width, height, scale) => { server.resize(width, height, scale) },
    visible: (on) => { server.visible(on) },
    fullscreen: (on) => { server.fullscreen(on) },
    drop: (x, y, uris, text) => { server.drop(x, y, uris, text) },
    close: () => { server.close(); renderer.close() }
  }
})
```

Sound is on by itself (`sound: false` turns it off); a session bus is a `Service` of `openDisplay({ services })`: a path and what to do with each program's port.
