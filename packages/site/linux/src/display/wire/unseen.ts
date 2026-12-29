// What nobody sees costs nothing: its program gets no frame callback, its buffers come back once a second, its
// toplevel is told it is suspended (xdg-shell 6) and the graphics decoder that draws it is told to go slowly.
import type { Server } from './server.js'
import type { Surface } from './surface.js'

/** How often a buffer of an unseen surface is read, where the program waits for it, and given back. */
const PACE_MS = 1000

export class Unseen {
  private readonly releases = new Map<number, (() => void)[]>()
  private readonly committed = new Set<number>()
  private timer: ReturnType<typeof setTimeout> | undefined

  private readonly server: Server
  constructor (server: Server) {
    this.server = server
  }

  /** Keeps back the release of a buffer a newer one replaced. */
  later (surface: number, release: () => void): void {
    const held = this.releases.get(surface)
    if (held === undefined) this.releases.set(surface, [release])
    else if (held.push(release) > 64) held.shift()?.()
    this.arm()
  }

  /** An unseen surface was given something new. */
  committedTo (surface: number): void {
    this.committed.add(surface)
    this.arm()
  }

  private arm (): void { this.timer ??= setTimeout(() => { this.pace() }, PACE_MS) }

  /** A replaced buffer goes back unread. Where nothing replaced the last one, the program may be waiting for it. */
  private pace (): void {
    this.timer = undefined
    const due = new Set([...this.releases.keys(), ...this.committed])
    this.committed.clear()
    for (const id of due) {
      const held = this.releases.get(id)
      this.releases.delete(id)
      // A frame of a graphics decoder is not waited for: it is read when it is seen.
      if (held === undefined) { if (this.server.surfaces.get(id)?.drawnBy === undefined) this.server.renderer.read?.(id) }
      else for (const release of held) release()
    }
  }

  /** What is seen has changed. */
  changed (): void {
    for (const id of [...this.releases.keys(), ...this.committed]) {
      if (this.server.unseen.is(id)) continue
      for (const release of this.releases.get(id) ?? []) release()
      this.releases.delete(id)
      this.committed.delete(id)
    }
    for (const window of this.server.windows.toplevels) window.surface.toplevel?.suspend(this.wholly(window.surface))
    const drawers = new Set<number>()
    for (const surface of this.server.surfaces.values()) if (surface.drawnBy !== undefined) drawers.add(surface.drawnBy)
    for (const drawer of drawers) this.tell(drawer)
  }

  is (surface: number): boolean {
    // The renderer is not told of a window put away, so it does not know its surfaces to be unseen.
    const of = this.server.surfaces.get(surface), window = of === undefined ? undefined : this.server.windows.windowOf(of)
    return (window !== undefined && this.server.windows.hidden(window)) || (this.server.renderer.unseen?.(surface) ?? this.server.hidden)
  }

  private wholly (surface: Surface): boolean {
    return this.is(surface.id) && [...surface.below, ...surface.above].every((sub) => sub.surface.buffer === null || this.wholly(sub.surface))
  }

  /** Whether nothing that a graphics connection draws is seen. */
  tell (drawer: number): void {
    let quiet = true
    for (const surface of this.server.surfaces.values()) if (surface.drawnBy === drawer && !this.is(surface.id)) { quiet = false; break }
    this.server.frames.quiet(drawer, quiet)
  }

  close (): void {
    clearTimeout(this.timer)
    this.releases.clear()
    this.committed.clear()
  }
}
