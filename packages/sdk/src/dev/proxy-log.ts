// What the proxy says in the log is bounded, whatever a request chooses, and a line about a page is said once: a finding about a page is printed the
// first time its text is seen and never again in a run, whichever page it is about, for twenty lines of a page at most and then once more to count the
// rest; the pages are the first fifty the developer's own browser opens and, apart, the first twenty that anything else that is not another site's asks
// for, so a run prints 1,472 lines about pages at most and forgets none. A kind of line (a refused host, origin or fetch mode, an answer that cannot be
// written, a connection closed while a body was sent) is said for a few different values and then once more to say that no more are; the dev server's
// stops are said for a few and counted apart for the developer's own requests and for the rest; and a request another site's page started says
// nothing. The names a request chose (the path of a page, the file a page's handlers were moved into) are shown as `requestTarget` shows a request,
// never decoded and never uncut: two pages whose paths differ only after the cut are shown by the same name, and a line about one of them is not
// said again about the other.
import type { PageFile } from '../bundle/page.ts'
import type { Finding } from '../findings.ts'
import type { Asker } from '../host-guard.ts'
import * as words from '../words.ts'
import type { LineKind } from '../words.ts'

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

/**
 * How many different lines a run prints about one page; past it one line says how many more the page has, and the page prints no more in this run.
 * A page gives one line for each finding, and a `javascript:` link, an import map or a meta policy are one finding each, with the line they are on:
 * a page of an older app has hundreds. With the two bounds on pages, a run prints (50 + 20) * (20 + 1) + 2 = 1,472 lines about pages at most.
 */
export const MOST_FINDINGS_OF_A_PAGE = 20

/** How many different values of one kind of line (a refused host, a refused origin, a refused fetch mode, an answer that cannot be written) a run prints, then one line says no more are. */
export const MOST_LINES_OF_A_KIND = 10

/**
 * How many times a run says that the dev server stopped answering (each with the line that it answers again), for the developer's own requests and,
 * apart, for every other request that is not another site's; a stop after that is counted, not said.
 */
export const MOST_UNREACHED = 20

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
 * What a run says about its pages. The findings of a page are given together, as one read of it gave them: each is said the first time its line is
 * seen, named by `shown`, the path as the request wrote it, never by the page's path (which a request writes, uncut). A page has at most `most`
 * different lines and, when a read has more, one line that counts them, said once for the page; a line is said once whoever asked for the page, and
 * once whichever page has it: the text is what is kept (`printed`), so two pages shown by the same name say it once between them, and each still has its
 * own `most`. What is kept is at most `most` lines for each page that has a place. The first `limits.own` pages the developer's own browser opens and
 * the first `limits.near` pages anything else asks for have places, each class with one line when its places are spent, and the pages after them are
 * counted, not said. A finding for a page another site's page started loading is said nowhere and counts for nothing.
 */
export function pageFindings (
  log: (line: string) => void,
  limits = { own: MOST_PAGES, near: MOST_NEAR_PAGES },
  most = MOST_FINDINGS_OF_A_PAGE
): (findings: readonly Finding[], shown: string, asker: Asker) => void {
  const pages = { own: new Set<string>(), near: new Set<string>() }
  const capped = { own: false, near: false }
  /** The lines each page has, said by it or by another page that is shown by the same name; at most `most` for a page. */
  const said = new Map<string, Set<string>>()
  /** The text of every line a run has printed about a page. */
  const printed = new Set<string>()
  const counted = new Set<string>()
  const print = (line: string): void => {
    if (printed.has(line)) return
    printed.add(line)
    log(line)
  }
  return (findings, shown, asker) => {
    if (asker === 'another') return
    const places = pages[asker]
    const rest = new Map<string, Set<string>>()
    for (const finding of findings) {
      if (!places.has(finding.file)) {
        if (places.size >= limits[asker]) {
          if (!capped[asker]) log(asker === 'own' ? words.devProxyFindingsCapped(places.size) : words.devProxyNearFindingsCapped(places.size))
          capped[asker] = true
          continue
        }
        places.add(finding.file)
      }
      if (counted.has(finding.file)) continue
      const line = words.findingLine({ ...finding, file: shown })
      const lines = said.get(finding.file) ?? new Set<string>()
      said.set(finding.file, lines)
      if (lines.has(line)) continue
      if (lines.size < most) {
        lines.add(line)
        print(line)
      } else {
        const more = rest.get(finding.file) ?? new Set<string>()
        rest.set(finding.file, more.add(line))
      }
    }
    for (const [file, more] of rest) {
      counted.add(file)
      print(words.devProxyPageFindingsCapped(shown, most, more.size))
    }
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
 * that). Past `most` stops one line, `capped`'s, says that no more are said, and neither line is said for a stop after it. One set of lines is for
 * one class of asker: each class has its own, so what one class spends is not another's.
 */
export function reachLines (
  log: (line: string) => void,
  address: string,
  most = MOST_UNREACHED,
  capped: (address: string, count: number) => string = words.devProxyReachCapped
): { stopped: (code: string) => void, answers: () => void } {
  let stops = 0
  let said = false
  return {
    stopped: (code) => {
      stops += 1
      said = stops <= most
      if (said) log(words.devProxyUnreached(address, code))
      else if (stops === most + 1) log(capped(address, most))
    },
    answers: () => {
      if (said) log(words.devProxyAnswers(address))
      said = false
    }
  }
}
