// The questions of `init` put to a person at a terminal, one line each.
import { createInterface } from 'node:readline/promises'
import type { Readable, Writable } from 'node:stream'

export interface Prompter {
  /** The line the person answers, or undefined once the input has ended. */
  ask(question: string): Promise<string | undefined>
  close(): void
}

export function createPrompter (input: Readable, output: Writable): Prompter {
  const lines = createInterface({ input, output })
  let ended = false
  const closed = new Promise<undefined>((resolve) => {
    lines.once('close', () => {
      ended = true
      resolve(undefined)
    })
  })
  return {
    ask: async (question) => (ended ? undefined : await Promise.race([lines.question(question), closed])),
    close: () => lines.close()
  }
}
