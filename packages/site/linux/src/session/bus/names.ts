// Who owns which well-known name, and who waits for it: the rules of RequestName and ReleaseName.

export const ALLOW_REPLACEMENT = 1
export const REPLACE_EXISTING = 2
export const DO_NOT_QUEUE = 4

export const PRIMARY_OWNER = 1
export const IN_QUEUE = 2
export const EXISTS = 3
export const ALREADY_OWNER = 4
export const RELEASED = 1
export const NON_EXISTENT = 2
export const NOT_OWNER = 3

interface Claim { owner: string, flags: number }

/** Told after each change of a name's owner; `''` is nobody. */
export type OwnerChange = (name: string, was: string, is: string) => void

export class Names {
  private readonly queues = new Map<string, Claim[]>()
  private readonly changed: OwnerChange
  constructor (changed: OwnerChange) {
    this.changed = changed
  }

  owner (name: string): string | undefined { return this.queues.get(name)?.[0]?.owner }
  queue (name: string): string[] { return (this.queues.get(name) ?? []).map((claim) => claim.owner) }
  list (): string[] { return [...this.queues.keys()] }
  /** The names `owner` is the first of. */
  ownedBy (owner: string): string[] { return this.list().filter((name) => this.owner(name) === owner) }
  held (owner: string): number {
    let count = 0
    for (const queue of this.queues.values()) if (queue.some((claim) => claim.owner === owner)) count++
    return count
  }

  request (name: string, owner: string, flags: number): number {
    const queue = this.queues.get(name)
    const first = queue?.[0]
    if (queue === undefined || first === undefined) {
      this.queues.set(name, [{ owner, flags }])
      this.changed(name, '', owner)
      return PRIMARY_OWNER
    }
    if (first.owner === owner) { first.flags = flags; return ALREADY_OWNER }
    const mine = queue.findIndex((claim) => claim.owner === owner)
    if ((first.flags & ALLOW_REPLACEMENT) !== 0 && (flags & REPLACE_EXISTING) !== 0) {
      if (mine >= 0) queue.splice(mine, 1)
      queue.unshift({ owner, flags })
      // The replaced owner waits next in line, unless it said it would not.
      if ((first.flags & DO_NOT_QUEUE) !== 0) queue.splice(1, 1)
      this.changed(name, first.owner, owner)
      return PRIMARY_OWNER
    }
    if ((flags & DO_NOT_QUEUE) !== 0) {
      if (mine >= 0) queue.splice(mine, 1)
      return EXISTS
    }
    const claim = queue[mine]
    if (claim !== undefined) claim.flags = flags
    else queue.push({ owner, flags })
    return IN_QUEUE
  }

  release (name: string, owner: string): number {
    const queue = this.queues.get(name)
    if (queue === undefined) return NON_EXISTENT
    const mine = queue.findIndex((claim) => claim.owner === owner)
    if (mine < 0) return NOT_OWNER
    queue.splice(mine, 1)
    if (mine === 0) {
      const next = queue[0]?.owner ?? ''
      if (next === '') this.queues.delete(name)
      this.changed(name, owner, next)
    }
    return RELEASED
  }

  /** A connection is gone: every name it holds or waits for is given up. */
  drop (owner: string): void {
    for (const name of [...this.queues.keys()]) this.release(name, owner)
  }
}
