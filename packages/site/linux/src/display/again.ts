// A graphics card that is not there yet is asked for again: the browser's graphics process can be starting, or
// starting over after a driver's reset, when it is first asked.

export const WAITS_MS: readonly number[] = [250, 1000, 3000]

export type Again = <T>(ask: () => T | undefined | Promise<T | undefined>) => Promise<T | undefined>

/**
 * Asks until something other than undefined comes, after each of the waits. Once all of them brought nothing, the
 * next call asks once only, so that a computer with no card is not waited for at every try; an answer starts over.
 */
export function again (waits: readonly number[] = WAITS_MS): Again {
  let gaveUp = false
  return async ask => {
    let got = await ask()
    for (const wait of gaveUp ? [] : waits) {
      if (got !== undefined) break
      await new Promise(resolve => { setTimeout(resolve, wait) })
      got = await ask()
    }
    gaveUp = got === undefined
    return got
  }
}
