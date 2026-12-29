# The renderer

Shows the programs' windows on one canvas with WebGL2, in the display Worker. `createRenderer(canvas)` gives the `Renderer` of
`../../seams.ts`. Nothing here speaks Wayland, and nothing here may import the page's code.

## What a caller has to know

| Matter | Rule |
|---|---|
| `x`, `y` of a window | Where the top left corner of its geometry is on the screen, in window units, for popups and the cursor too: not relative to the parent |
| A title bar | Drawn for a `toplevel` with `decorated` set that is not fullscreen and does not cover the canvas. It stands `TITLE_HEIGHT` units above the geometry. A maximized window other than the first is given to the renderer as not maximized, so it keeps the bar, and fills the canvas below it |
| What `hit()` adds | `edges`, the bits of `xdg_toplevel.resize_edge`, with the part `edge`; `button: 'maximize'` with the part `title`. On a frame, `x` and `y` count from the window surface's origin |
| Moving, resizing, closing, maximizing | The caller's: the renderer draws the frame and says what was hit |
| `surface()` | Reads the content before it returns, and calls `uploaded`, unless the surface already committed in this frame: then the newest content is read when the frame is drawn (`hold.ts`). Pass `damage` once: an empty list means the pixels did not change, or, for a new bitmap, that all of it is new |
| A bitmap | Closed when another replaces it or its surface is dropped. Until then it is kept, for a lost context |
| `onFrame` | Once after any call that could change the picture, drawn or not, so that a program's frame callback is answered. Never while the tab is hidden |

## Files

| File | What it holds |
|---|---|
| `index.ts` | The `Renderer`: scheduling and resize |
| `context.ts` | A lost context: kept for coming back, and said when it does not |
| `hold.ts` | One upload a frame for a surface that commits faster than frames are drawn |
| `surfaces.ts`, `texture.ts`, `memory.ts`, `formats.ts` | A texture for each surface, read from the program's memory |
| `geometry.ts` | Scale, transform and source rectangle; content pixels to canvas pixels |
| `walk.ts`, `scene.ts`, `changes.ts` | The surfaces of each window, the list to draw, and what differs from the last frame |
| `painter.ts`, `programs.ts` | Scissored drawing that leaves out what is hidden |
| `frame.ts`, `titlebar.ts`, `hit.ts` | The plain frame, and what is under a point |

Tests are in `tests/render/`: `npx vitest run tests/render` (`CHROMIUM` names a browser other than Playwright's). `linux.test.ts`
compares with Weston and says how to take the screenshots.
