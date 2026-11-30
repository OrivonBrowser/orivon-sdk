// The part of a browser that tells a page's observers what changed, as the DOM standard has it (the stand holds it as the standard says; an engine call shows what
// an engine does with it): each `MutationObserver` has a queue of its own that fills while it observes, the observers are told in the order they were made, the first
// change queues one microtask that tells them, a microtask the page queued before that change runs ahead of it and one queued after runs behind, and `takeRecords` hands
// an observer its queue and empties it. An observer is told of the elements added (`childList`) and, when it asks (`attributes`), of each change of the attributes it
// filters for (`attributeFilter`), with the value the attribute had (`attributeOldValue`), for an element in the page and not for one that is outside it or in a shadow tree.
// What only an engine shows, and the engine calls of the step read: that a record of each change is made, as many as there were, in the order they happened, and that an
// observer made with an attribute filter makes no record for another attribute.
import type { Stand } from './page-stand.ts'

/** What an observer is told: an element added or removed (`childList`) or an attribute that changed (`attributes`). */
export interface StandRecord {
  type: 'childList' | 'attributes'
  addedNodes: Stand[]
  removedNodes: Stand[]
  /** The element whose attribute changed, or what holds an element that was added. */
  target: unknown
  attributeName: string | null
  /** The value an attribute had before it changed, when the observer asked for it (`attributeOldValue`), and null for an attribute that was not there. */
  oldValue: string | null
}

/** What an observer asks for: the elements added, and which attribute changes. With nothing said it asks for `childList`, as the files of the stand's first cases did. */
export interface StandOptions {
  childList?: boolean
  subtree?: boolean
  attributes?: boolean
  attributeFilter?: readonly string[]
  attributeOldValue?: boolean
}

type Callback = (records: StandRecord[], observer: unknown) => void

/** What the stand keeps of one observer: its function, whether it observes the document, and what it has not been told yet. */
interface Watcher {
  callback: Callback
  /** The `MutationObserver` the page holds, which its function is called with. */
  object: unknown
  observing: boolean
  options: StandOptions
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

  /** An element was added to the page: each observer that observes it has a record of it, and the microtask that tells them is queued when none is. */
  added (element: Stand): void {
    this.record(this.made.filter((one) => one.observing && one.options.childList === true), { type: 'childList', addedNodes: [element], removedNodes: [], target: element.parentNode, attributeName: null, oldValue: null })
  }

  /** An element left the page, or the place it was in (`from`, what held it): each observer that observes the document has a record of the removal. */
  removed (element: Stand, from: unknown): void {
    this.record(this.made.filter((one) => one.observing && one.options.childList === true), { type: 'childList', addedNodes: [], removedNodes: [element], target: from, attributeName: null, oldValue: null })
  }

  /** The records that name `element` as added are dropped, as if the browser never made them: what the observer is not told of, as it is not of an element in a shadow tree. */
  forget (element: Stand): void {
    for (const one of this.made) one.queue = one.queue.filter((record) => !record.addedNodes.includes(element))
  }

  /** An attribute of an element in the page changed from `old` (null when it was not there): each observer that asks for that attribute has a record of it. */
  changed (element: Stand, name: string, old: string | null): void {
    const asking = this.made.filter((one) => one.observing && (one.options.attributes === true || one.options.attributeFilter !== undefined || one.options.attributeOldValue === true) &&
      (one.options.attributeFilter === undefined || one.options.attributeFilter.includes(name)))
    for (const one of asking) {
      one.queue.push({ type: 'attributes', addedNodes: [], removedNodes: [], target: element, attributeName: name, oldValue: one.options.attributeOldValue === true ? old : null })
    }
    this.announce(asking.length > 0)
  }

  private record (observers: readonly Watcher[], record: StandRecord): void {
    for (const one of observers) one.queue.push(record)
    this.announce(observers.length > 0)
  }

  /** The microtask that tells the observers, queued when a record was made and none is queued already. */
  private announce (queued: boolean): void {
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

  /** A `MutationObserver` of the document, as a page's global scope holds it. It observes from `observe` on, and `observe` again replaces what it asked for. */
  get MutationObserver (): new (callback: Callback) => { observe: (target: unknown, options?: StandOptions) => void, disconnect: () => void, takeRecords: () => StandRecord[] } {
    const watch = this
    return class {
      private readonly watcher: Watcher
      constructor (callback: Callback) {
        this.watcher = { callback, object: this, observing: false, options: {}, queue: [] }
        watch.made.push(this.watcher)
      }
      observe (_target: unknown, options: StandOptions = { childList: true }): void {
        this.watcher.observing = true
        this.watcher.options = options
      }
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
