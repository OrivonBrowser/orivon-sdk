// A program's output arrives in chunks that end wherever they end; the console shows one entry a call. Whole lines are
// said together, and what has no end of line yet waits a moment for one, so that a prompt is still seen. A carriage
// return ends a line too: a status line that rewrites itself is seen as it goes.

export const WAIT_MS = 200
/** The most that waits for its end of line. */
export const HELD = 8192

export interface Lines { push: (chunk: unknown) => string, end: () => void }

export function lines (say: (text: string) => void): Lines {
  const decoder = new TextDecoder()
  let rest = ''
  let returned = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const stop = (): void => {
    clearTimeout(timer)
    timer = undefined
  }
  const flush = (): void => {
    stop()
    if (rest !== '') say(rest)
    rest = ''
  }
  return {
    /** Answers the chunk as text. */
    push (chunk) {
      // A character cut in two by the chunk's end is read with the next one.
      const text = chunk instanceof Uint8Array ? decoder.decode(chunk, { stream: true }) : String(chunk)
      // The other half of a CR LF the last chunk cut in two is not a line of its own.
      const fresh = returned && text.startsWith('\n') ? text.slice(1) : text
      if (text !== '') returned = text.endsWith('\r')
      const last = Math.max(fresh.lastIndexOf('\n'), fresh.lastIndexOf('\r'))
      if (last === -1) rest += fresh
      else {
        stop()
        say((rest + fresh.slice(0, last)).replace(/\r$/, ''))
        rest = fresh.slice(last + 1)
      }
      if (rest.length > HELD) flush()
      else if (rest !== '') timer ??= setTimeout(flush, WAIT_MS)
      return text
    },
    end () {
      rest += decoder.decode()
      flush()
    }
  }
}
