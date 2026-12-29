// Where the window manager's facts meet the Wayland surfaces Xwayland made. Both sides arrive in either order: the manager
// hears of a window's surface on the X connection, the Wayland server on Xwayland's own. One of these for each program,
// since each program's Xwayland counts its serials from one.
import type { SurfaceRef, XWindowState, XwmControls, XwmShell } from './shell.js'

/** The Wayland server's end of one Xwayland surface. */
export interface SurfaceHandle {
  /** The surface is this window now; `undefined`, it is none. */
  update: (window: XWindowState | undefined, controls: XwmControls) => void
}

const key = (ref: SurfaceRef): string => 'serial' in ref ? `s${ref.serial}` : `o${ref.objectId}`

export class XSurfaces {
  private readonly windows = new Map<string, XWindowState>()
  private readonly handles = new Map<string, SurfaceHandle>()
  private readonly keys = new Map<number, string>()
  controls: XwmControls | undefined

  /** The Wayland server saw a surface with this name. Returns what to call when the surface is gone. */
  add (ref: SurfaceRef, handle: SurfaceHandle): () => void {
    const name = key(ref)
    this.handles.set(name, handle)
    this.tell(name)
    return () => { if (this.handles.get(name) === handle) this.handles.delete(name) }
  }

  /** The window manager's `show` and `hide`. */
  shell (): Pick<XwmShell, 'show' | 'hide'> {
    return {
      show: window => {
        const name = key(window.surface)
        const before = this.keys.get(window.id)
        if (before !== undefined && before !== name) this.drop(before)
        this.keys.set(window.id, name)
        this.windows.set(name, window)
        this.tell(name)
      },
      hide: id => {
        const name = this.keys.get(id)
        this.keys.delete(id)
        if (name !== undefined) this.drop(name)
      },
    }
  }

  private drop (name: string): void {
    this.windows.delete(name)
    this.tell(name)
  }

  private tell (name: string): void {
    if (this.controls !== undefined) this.handles.get(name)?.update(this.windows.get(name), this.controls)
  }
}
