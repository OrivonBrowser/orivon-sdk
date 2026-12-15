// The types of index.js, written by hand: tests/exports.test.ts keeps the two lists of exports equal.
import type { CapabilityRequest, Grant, Orivon, OrivonErrorCode } from '@orivon/contracts'

/**
 * Which of four things this page is to the browser. `absent`: there is no `window.orivon`. `registered`: the browser knows this
 * site's manifest. `unregistered`: it does not. `refused`: it will not speak for this page (its fail-closed surface).
 */
export type SiteState = 'absent' | 'unregistered' | 'registered' | 'refused'

/** What the browser has granted this site. `loaded` is false until a read has succeeded; the object is frozen. */
export interface GrantsSnapshot {
  readonly loaded: boolean
  readonly grants: readonly Grant[]
}

/** The grants as a store, in the shape `useSyncExternalStore` and the other frameworks' store contracts read. */
export interface GrantsStore {
  /** The snapshot. Its identity changes only when its content does. */
  get(): GrantsSnapshot
  /** Calls `listener`, with no argument, after each change. The first listener starts the following, and the last to leave stops it. Returns the function that removes it. */
  subscribe(listener: () => void): () => void
  /** Reads the grants again. Rejects when the browser rejects, and the snapshot is then unchanged. Resolves with the current snapshot. */
  refresh(): Promise<GrantsSnapshot>
  /** Asks the browser to grant a capability, which may prompt the person, then reads the grants again whatever the answer. False with no browser to ask. */
  request(capability: CapabilityRequest): Promise<boolean>
}

export interface RetryOptions {
  /** How many more times to try after the first. 3 by default, never over 10. */
  readonly retries?: number
  /** The first wait, doubled each time. 1000 by default. */
  readonly delayMs?: number
  /** Ends the waiting and the attempts, rejecting with the signal's reason. */
  readonly signal?: AbortSignal
}

/** A failure in the browser's words. */
export interface Explained {
  readonly code: OrivonErrorCode
  /** One plain sentence for the person. */
  readonly words: string
}

/**
 * The `orivon` of this page: the browser's own `window.orivon` in Orivon, and the same shape in any other place, where each function rejects
 * (one that answers at once throws) with a sentence that says the page is not running in Orivon and names `isOrivon()`.
 */
export const orivon: Orivon

/** The `window.orivon` the browser gave this page, or null. */
export function getOrivon (): Orivon | null

/** Whether this page is open in Orivon, which is whether `getOrivon()` finds the page's `window.orivon`. False wherever there is none: in Chrome, in a frame, in a server render, in a test, in the main process of an Electron app. */
export function isOrivon (): boolean

/** Which of four things this page is to the browser. Rejects for a failure no state describes (a `timeout`, a `limit` that outlasts the retries). */
export function siteState (): Promise<SiteState>

/** What the browser has granted this site. */
export const grants: GrantsStore

/** Hears each link the person sends to this site, once. A link sent while no listener is registered waits for the first one added. Returns the function that removes the listener. */
export function onOpenUrl (listener: (url: string) => void): () => void

/** One sentence for a failure of `orivon.*`: the code it carries, or `internal` for anything that carries none. */
export function explain (error: unknown): Explained

/** Runs `fn`, and when it fails with a `limit` waits and runs it again a bounded number of times. A spent daily budget and every other failure are thrown at once. */
export function retryOnLimit<T> (fn: (attempt: number) => T | Promise<T>, options?: RetryOptions): Promise<T>
