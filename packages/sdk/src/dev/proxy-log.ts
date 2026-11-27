// What the proxy says in the log says each thing once: what a dev server writes into its pages at every load, and what a page of
// another site tries at every request, is one line the first time and none after. A finding about a page is the developer's: it is
// printed for a page the developer's own browser opened, and for no page that a page of another site started loading.
import type { Finding } from '../findings.ts'
import * as words from '../words.ts'

const REMEMBERED = 2000

/**
 * How many distinct pages a run prints findings for. The pages a developer opens in one run are a few dozen at most, and their findings
 * are the same few things; past fifty, a page is one more address of a route (a blog's posts, a product's pages) or something that asks
 * for addresses in bulk, and each line it printed would push the lines that matter out of the terminal.
 */
export const MOST_PAGES = 50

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

/**
 * What a run says about its pages: a finding the first time its page and its words are seen, named by `shown`, the path as the request
 * wrote it, never by the page's path (which a request writes, uncut). The findings of the first `MOST_PAGES` pages are said; one line
 * then says that no more are, and the pages after them are counted, not said. A finding that `own` says is not the developer's (a
 * page another site's page started loading) is said nowhere and counts for nothing.
 */
export function pageFindings (log: (line: string) => void, limit = MOST_PAGES): (finding: Finding, shown: string, own: boolean) => void {
  const once = onceEach(log)
  const pages = new Set<string>()
  let capped = false
  return (finding, shown, own) => {
    if (!own) return
    if (!pages.has(finding.file)) {
      if (pages.size >= limit) {
        if (!capped) log(words.devProxyFindingsCapped(pages.size))
        capped = true
        return
      }
      pages.add(finding.file)
    }
    once(findingKey(finding), words.findingLine({ ...finding, file: shown }))
  }
}
