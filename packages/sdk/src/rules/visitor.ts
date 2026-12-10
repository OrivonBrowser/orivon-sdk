// What `check` says of the visitor page. For a project that builds it, `build` places it on every page, so the one hint is that no address is
// named for a visitor on an ordinary domain. For a project with no build the pages are the developer's own: a page with none of it gets a hint
// that says how to add it, and a page that carries it must have its files. A page is read as `build` reads it, so a built site and a hand-made
// one are judged by one rule; the files of the visitor page are no finding as scripts of the project (`reach.ts` leaves them out).
import { folderOf } from '../bundle/page-head.ts'
import { UTF8 } from '../bundle/tree.ts'
import { VISITOR_FILES, VISITOR_FOLDER, carriesVisitor, visitorTags } from '../bundle/visitor.ts'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { declaredIntegrations } from '../manifest-read.ts'
import { gateOf } from '../project.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { MOST_PAGES_WITHOUT_LINK, pagesOf } from './pages.ts'

/** The files of the visitor page that a page's two script tags do not load: the second script finds the stylesheet and the mark beside itself, and the text is copied into each page. A tag that leads nowhere is the rule for a file a page loads and the site lacks. */
const NOT_LOADED_BY_A_TAG = VISITOR_FILES.filter((name) => !name.endsWith('.js'))

interface Read {
  path: string
  carries: boolean
}

const decoded = (bytes: Uint8Array): string | undefined => {
  try {
    return UTF8.decode(bytes)
  } catch {
    return undefined
  }
}

/** Each page of the site folder with whether it loads the visitor page's script; a page that is not UTF-8 text is left out, as the pages rule says. */
function readPages (site: Site): Read[] {
  const read: Read[] = []
  for (const path of pagesOf(site)) {
    const bytes = site.read(path)
    const text = bytes === undefined ? undefined : decoded(bytes)
    if (text !== undefined) read.push({ path, carries: carriesVisitor(text, path) })
  }
  return read
}

/** A hint on each of the first pages with no visitor page, then one line for the others, as the pages with no link to the manifest are said. */
function noVisitorHints (pages: readonly Read[]): Finding[] {
  const lacking = pages.filter((page) => !page.carries)
  const shown = lacking.slice(0, MOST_PAGES_WITHOUT_LINK).map(({ path }) => hint(path, words.pageNoVisitor(visitorTags(folderOf(path), { mode: 'page' }))))
  return lacking.length > MOST_PAGES_WITHOUT_LINK ? [...shown, hint('.', words.pagesNoVisitorMore(lacking.length - MOST_PAGES_WITHOUT_LINK))] : shown
}

/** A warning on the first page that carries the visitor page for each of its files that no tag loads and the site folder lacks. */
function missingFiles (site: Site, pages: readonly Read[]): Finding[] {
  const carrier = pages.find((page) => page.carries)
  if (carrier === undefined) return []
  const held = new Set(site.files())
  return NOT_LOADED_BY_A_TAG.filter((name) => !held.has(`${VISITOR_FOLDER}/${name}`)).map((name) => warning(carrier.path, words.reachVisitorFileMissing(`${VISITOR_FOLDER}/${name}`)))
}

/**
 * A visitor on an ordinary domain has an address to be sent to only when `gate.address` names one; on a gateway or an `.eth` gateway the page knows it
 * from where it is. A project with no build and no integration is asked for the visitor page on each page unless `gate` is `off`: an integration's
 * folder is added from the browser's own screens, and shows no page to a visitor.
 */
export function visitorRules (ctx: Context): Finding[] {
  const gate = gateOf(ctx.config)
  const built = ctx.built ?? ctx.config.build !== undefined
  const pages = readPages(ctx.site)
  const asked = !built && gate.mode !== 'off' && declaredIntegrations(ctx.manifest).length === 0
  return [
    ...(built && gate.mode !== 'off' && gate.address === undefined ? [hint(words.PROJECT_FILE, words.reachVisitorNoAddress)] : []),
    ...(asked ? noVisitorHints(pages) : []),
    ...missingFiles(ctx.site, pages)
  ]
}
