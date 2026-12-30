// The questions of `init` put to whoever is on standard input, one line each: a person at a terminal, or a script that
// wrote its answers ahead on a pipe or in a file.
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { waitingForAnswer } from './words/init.ts'

export interface Prompter {
  /** The line that answers `question`, or undefined once the input has ended and no line is left. */
  ask(question: string): Promise<string | undefined>
  close(): void
}

/** How long a pipe may stay silent before its question is shown: a shell that left it open waits for ever otherwise. */
const SILENT_MS = 3000

export function createPrompter (input: Readable, output: Writable): Prompter {
  // Line editing is for a real terminal; a pipe is read as plain lines and nothing is echoed back by the reader.
  const terminal = (input as { isTTY?: boolean }).isTTY === true && (output as { isTTY?: boolean }).isTTY === true
  const lines = createInterface({ input, output, terminal })
  // A paste, or a pipe, delivers several lines at once: the ones no question has asked for yet wait here, so none is lost.
  const waiting: string[] = []
  let taker: ((line: string | undefined) => void) | undefined
  let ended = false
  lines.on('line', (line) => {
    const take = taker
    taker = undefined
    if (take === undefined) waiting.push(line)
    else take(line)
  })
  lines.once('close', () => {
    ended = true
    const take = taker
    taker = undefined
    take?.(undefined)
  })
  const nextLine = (): Promise<string | undefined> => new Promise((resolve) => { taker = resolve })
  return {
    ask: async (question) => {
      const early = waiting.shift()
      if (early !== undefined) {
        // The terminal showed a pasted line as it came in: here it is again beside the question it answers.
        output.write(`${question}${early}\n`)
        return early
      }
      if (ended) return undefined
      // Nobody watches a pipe fill: its question is written with its answer, and none for a line that never came.
      if (terminal) {
        lines.setPrompt(question)
        lines.prompt()
      }
      let shown = false
      const late = terminal ? undefined : setTimeout(() => {
        shown = true
        output.write(waitingForAnswer(question))
      }, SILENT_MS)
      const line = await nextLine()
      clearTimeout(late)
      if (line !== undefined && !terminal) output.write(shown ? `${line}\n` : `${question}${line}\n`)
      return line
    },
    close: () => lines.close()
  }
}
