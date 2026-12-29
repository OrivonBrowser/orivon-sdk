// One clipboard for the Wayland programs, the X programs and the page. Each side is told of what the others copied and never
// of its own: a side that heard its own copy back would take the selection from the program that holds it.
import type { ClipboardLink } from '../../seams.js'

type Held = ClipboardLink['outside']

export interface ClipboardHub {
  /** The Wayland server's link. */
  readonly wayland: ClipboardLink
  /** The link of every X window manager. */
  readonly x: ClipboardLink
}

/** `toX` and `toWayland` run when that side has something new to read in `outside`. */
export function clipboardHub (page: ClipboardLink, toX: () => void, toWayland: () => void): ClipboardHub {
  let seen: Held = page.outside
  let forWayland: Held = page.outside
  let forX: Held = page.outside
  // The page sets `outside` when the person pastes; it is the newest for both sides.
  const fromPage = (): void => {
    if (page.outside === seen) return
    seen = page.outside
    forWayland = forX = seen
  }
  return {
    wayland: {
      offered (types, read) {
        fromPage()
        forX = { types, read }
        page.offered(types, read)
        toX()
      },
      get outside () { fromPage(); return forWayland }
    },
    x: {
      offered (types, read) {
        fromPage()
        forWayland = { types, read }
        page.offered(types, read)
        toWayland()
      },
      get outside () { fromPage(); return forX }
    }
  }
}
