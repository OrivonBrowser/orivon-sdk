// What the proxy says in the log says each thing once: what a dev server writes into its pages at every load, and what a page of
// another site tries at every request, is one line the first time and none after.
import type { Finding } from '../findings.ts'

const REMEMBERED = 2000

/** `log`, but a line is passed on the first time its key is seen only; the oldest keys are forgotten past a few thousand. */
export function onceEach (log: (line: string) => void): (key: string, line: string) => void {
  const said = new Set<string>()
  return (key, line) => {
    if (said.has(key)) return
    said.add(key)
    if (said.size > REMEMBERED) said.delete(said.values().next().value as string)
    log(line)
  }
}

/** A finding, once for its page and its words. */
export const findingKey = (finding: Finding): string => `finding:${finding.file}\n${finding.level}\n${finding.what}`
