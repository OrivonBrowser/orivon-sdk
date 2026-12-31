// The clock of what a program is told with a time: input, frames and their presentation. It is the program's CLOCK_MONOTONIC,
// which counts from the moment the runtime takes the computer to have started; the runtime keeps that moment on the page's global
// under a name of its own, in ms since the epoch, from before the first program runs.

const KEY = Symbol.for('orivon.shim.computer-start')

let told: number | undefined

/** The moment, in the page. Undefined for a runtime whose monotonic clock counts from the epoch. */
export const started = (): number | undefined => (globalThis as unknown as Record<symbol, { started?: number } | undefined>)[KEY]?.started

/** What the page told a Worker. */
export function tellStarted (moment: number): void { told = moment }

/** The time of `stamp`, which counts as this realm's `performance.now()` does, in ms on the programs' monotonic clock. */
export const steady = (stamp: number): number => performance.timeOrigin + stamp - (told ?? started() ?? 0)
