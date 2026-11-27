// What the proxy says in the log is bounded, whatever a request chooses: a line is said once, a kind of line is said for a few different values and
// then once more to say that no more are, a finding about a page is said for the pages the developer's own browser opens and, apart, for a few
// pages of anything else that is not another site's, and a request another site's page started says nothing. The names a request chose (the path of a
// page, the file a page's handlers were moved into) are shown as `requestTarget` shows a request, never decoded and never uncut.
import type { PageFile } from '../bundle/page.ts'
import type { Finding } from '../findings.ts'
import type { Asker } from '../host-guard.ts'
import * as words from '../words.ts'
import type { LineKind } from '../words.ts'

const REMEMBERED = 2000

/**
 * How many distinct pages a run prints findings for, for the pages the developer's own browser opens (`Sec-Fetch-Site: same-origin` or
 * `none`). The pages a developer opens in one run are a few dozen at most, and their findings are the same few things; past fifty, a page is
 * one more address of a route (a blog's posts, a product's pages) or something that asks for addresses in bulk, and each line it printed would
 * push the lines that matter out of the terminal.
 */
export const MOST_PAGES = 50

/**
 * The same for every other request that is not another site's page: a page on another port of this computer (`same-site`) and a client that
 * sends no fetch metadata. Its places are its own, so that neither can spend the developer's; a developer whose browser sends no metadata sees
 * the first twenty pages of a run, which is what a project's own pages come to before the same findings repeat.
 */
export const MOST_NEAR_PAGES = 20

/** How many different values of one kind of line (a refused host, a refused origin, a refused fetch mode, an answer that cannot be written) a run prints, then one line says no more are. */
export const MOST_LINES_OF_A_KIND = 10

/** How many times a run says that the dev server stopped answering (each with the line that it answers again); a stop after that is counted, not said. */
export const MOST_UNREACHED = 20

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

/** A path as a request writes it: each folder and the name escaped; one that cannot be escaped (a lone surrogate) is left as it is. */
function writtenAs (path: string): string {
  try {
    return path.split('/').map(encodeURIComponent).join('/')
  } catch {
    return path
  }
}

/**
 * `finding`, with the name of each file the page was fitted into shown as a request shows a path: the name was made from the page's path,
 * decoded, so a request chose it, and a line that named it as it is would say what the request wrote, in the request's own words, at any length.
 */
export function fileNamesShown (finding: Finding, files: readonly PageFile[]): Finding {
  let what = finding.what
  for (const file of files) what = what.split(file.path).join(words.requestTarget(writtenAs(file.path)))
  return what === finding.what ? finding : { ...finding, what }
}

/**
 * What a run says about its pages: a finding the first time its page and its words are seen, named by `shown`, the path as the request
 * wrote it, never by the page's path (which a request writes, uncut). The findings of the first `limits.own` pages the developer's own browser
 * opens and of the first `limits.near` pages anything else asks for are said, each with one line when its places are spent, and the pages after
 * them are counted, not said. A finding for a page another site's page started loading is said nowhere and counts for nothing.
 */
export function pageFindings (log: (line: string) => void, limits = { own: MOST_PAGES, near: MOST_NEAR_PAGES }): (finding: Finding, shown: string, asker: Asker) => void {
  const once = onceEach(log)
  const pages = { own: new Set<string>(), near: new Set<string>() }
  const capped = { own: false, near: false }
  return (finding, shown, asker) => {
    if (asker === 'another') return
    const places = pages[asker]
    if (!places.has(finding.file)) {
      if (places.size >= limits[asker]) {
        if (!capped[asker]) log(asker === 'own' ? words.devProxyFindingsCapped(places.size) : words.devProxyNearFindingsCapped(places.size))
        capped[asker] = true
        return
      }
      places.add(finding.file)
    }
    const line = words.findingLine({ ...finding, file: shown })
    once(line, line)
  }
}

/** A line of a kind, said for the first `most` different values of that kind and then once more to say that no more are; a value said already is not said again. */
export function boundedLines (log: (line: string) => void, most = MOST_LINES_OF_A_KIND): (kind: LineKind, value: string, line: string) => void {
  const said = new Map<LineKind, Set<string>>()
  const capped = new Set<LineKind>()
  return (kind, value, line) => {
    const values = said.get(kind) ?? new Set<string>()
    said.set(kind, values)
    if (values.has(value)) return
    if (values.size >= most) {
      if (!capped.has(kind)) log(words.devProxyKindCapped(kind, values.size))
      capped.add(kind)
      return
    }
    values.add(value)
    log(line)
  }
}

/**
 * The two lines about whether the dev server answers: that it did not (when it is first found not to), and that it answers again (when it does after
 * that). Past `most` stops one line says that no more are said, and neither line is said for a stop after it.
 */
export function reachLines (log: (line: string) => void, address: string, most = MOST_UNREACHED): { stopped: (code: string) => void, answers: () => void } {
  let stops = 0
  let said = false
  return {
    stopped: (code) => {
      stops += 1
      said = stops <= most
      if (said) log(words.devProxyUnreached(address, code))
      else if (stops === most + 1) log(words.devProxyReachCapped(address, most))
    },
    answers: () => {
      if (said) log(words.devProxyAnswers(address))
      said = false
    }
  }
}
