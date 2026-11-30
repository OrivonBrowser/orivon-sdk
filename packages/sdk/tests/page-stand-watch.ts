// The part of a browser that tells a page's observers what changed, as the DOM standard has it (the stand holds it as the standard says; an engine call shows what
// an engine does with it): each `MutationObserver` has a queue of its own that fills while it observes, the observers are told in the order they were made, the first
// change queues one microtask that tells them, a microtask the page queued before that change runs ahead of it and one queued after runs behind, and `takeRecords` hands
// an observer its queue and empties it.
import type { Stand } from './page-stand.ts'

/** What an observer is told: the elements added since the last time, which is all the files ask of a record. */
export interface StandRecord {
  addedNodes: Stand[]
}

type Callback = (records: StandRecord[], observer: unknown) => void

/** What the stand keeps of one observer: its function, whether it observes the document, and what it has not been told yet. */
interface Watcher {
  callback: Callback
  /** The `MutationObserver` the page holds, which its function is called with. */
  object: unknown
  observing: boolean
  queue: StandRecord[]
}

export class StandWatch {
  /** Every observer made, in the order it was made: the order they are told in, whatever order they began to observe in. */
  private readonly made: Watcher[] = []
  private tasks: (() => void)[] = []
  /** The microtask that tells the observers, while one is queued and not run. */
  private notice: (() => void) | undefined

  /** How many observers observe the document now. */
  observing (): number { return this.made.filter((one) => one.observing).length }

  /** An element was added to the page: each observer that observes has a record of it, and the microtask that tells them is queued when none is. */
  added (element: Stand): void {
    let queued = false
    for (const one of this.made) {
      if (!one.observing) continue
      one.queue.push({ addedNodes: [element] })
      queued = true
    }
    if (!queued || this.notice !== undefined) return
    const notice = (): void => {
      if (this.notice !== notice) return
      this.notice = undefined
      this.checkpoint()
    }
    this.notice = notice
    this.tasks.push(notice)
  }

  /** Tells each observer, in the order they were made, what was added since it was last told. What an observer adds while it is told is for the microtask that follows. */
  checkpoint (): void {
    this.notice = undefined
    for (const one of [...this.made]) {
      if (!one.observing || one.queue.length === 0) continue
      const records = one.queue
      one.queue = []
      one.callback(records, one.object)
    }
  }

  /** A microtask the page queues (`queueMicrotask`), run by `drain` behind the ones queued before it. */
  queue (task: () => void): void { this.tasks.push(task) }

  /** Runs the microtasks, in the order they were queued, those queued by one that runs included: what a browser does when a script ends. */
  drain (): void {
    for (let task = this.tasks.shift(); task !== undefined; task = this.tasks.shift()) task()
  }

  /** A `MutationObserver` of the document, as a page's global scope holds it. It observes from `observe` on, and `observe` again changes nothing. */
  get MutationObserver (): new (callback: Callback) => { observe: (target: unknown, options?: unknown) => void, disconnect: () => void, takeRecords: () => StandRecord[] } {
    const watch = this
    return class {
      private readonly watcher: Watcher
      constructor (callback: Callback) {
        this.watcher = { callback, object: this, observing: false, queue: [] }
        watch.made.push(this.watcher)
      }
      observe (): void { this.watcher.observing = true }
      disconnect (): void {
        this.watcher.observing = false
        this.watcher.queue = []
      }
      takeRecords (): StandRecord[] {
        const records = this.watcher.queue
        this.watcher.queue = []
        return records
      }
    }
  }
}
