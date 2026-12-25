// What `check` says of the visitor page. For a project that builds it, `build` places it on every page, so the one hint is that no address is
// named for a visitor on an ordinary domain. For a project with no build the pages are the developer's own: a page with none of it gets a hint
// that says how to add it, a page that carries it must have its files, and its tag must carry what `gate` says the page shows of the site (the
// title, the description and the two pictures), with the pictures it names beside the files. A page is read as `build` reads it, so a built site
// and a hand-made one are judged by one rule; the files of the visitor page are no finding as scripts of the project (`reach.ts` leaves them out).
import { folderOf } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { UTF8 } from '../bundle/tree.ts'
import { VISITOR_FILES, VISITOR_FOLDER, VISITOR_SCRIPT, carriesVisitor, escapeAttribute, visitorSettingsOf, visitorTags } from '../bundle/visitor.ts'
import type { VisitorSettings } from '../bundle/visitor.ts'
import { hint, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { declaredIntegrations } from '../manifest-read.ts'
import { gateOf } from '../project.ts'
import type { ResolvedGate } from '../project.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { MOST_PAGES_WITHOUT_LINK, pagesOf } from './pages.ts'

/** The files of the visitor page that a page's two script tags do not load: the second script finds the stylesheet and the mark beside itself, and the text is copied into each page. A tag that leads nowhere is the rule for a file a page loads and the site lacks. */
const NOT_LOADED_BY_A_TAG = VISITOR_FILES.filter((name) => !name.endsWith('.js'))

interface Read {
  path: string
  carries: boolean
  /** The attributes of the tag that loads the visitor page's second script, where the page carries it. */
  tag?: ReadonlyMap<string, string>
}

/** The keys of `gate` a page's tag carries as `data-<key>`, in the order `build` writes them. */
const INVITE_KEYS = ['title', 'description', 'icon', 'background'] as const
const SCRIPT_AT_END = new RegExp(`(?:^|/)${VISITOR_SCRIPT.replaceAll('.', '\\.')}$`)

/** The attributes of the first tag of `text` that loads the visitor page's second script. */
const tagOf = (text: string): ReadonlyMap<string, string> | undefined =>
  readPage(text).elements.find((element) => element.html && element.name === 'script' && SCRIPT_AT_END.test((element.attrs.get('src') ?? '').replace(/[?#].*$/, '')))?.attrs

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
    if (text === undefined) continue
    const carries = carriesVisitor(text, path)
    const tag = carries ? tagOf(text) : undefined
    read.push({ path, carries, ...(tag === undefined ? {} : { tag }) })
  }
  return read
}

/** A hint on each of the first pages with no visitor page, with the tags that carry what `invite` says the page shows, then one line for the others, as the pages with no link to the manifest are said. */
function noVisitorHints (pages: readonly Read[], invite: VisitorSettings): Finding[] {
  const lacking = pages.filter((page) => !page.carries)
  const shown = lacking.slice(0, MOST_PAGES_WITHOUT_LINK).map(({ path }) => hint(path, words.pageNoVisitor(visitorTags(folderOf(path), invite))))
  return lacking.length > MOST_PAGES_WITHOUT_LINK ? [...shown, hint('.', words.pagesNoVisitorMore(lacking.length - MOST_PAGES_WITHOUT_LINK))] : shown
}

/** What a page with no build is to show of the site, as the tags carry it: the four of `gate` it names, the mode left at the default. */
const inviteOf = (gate: ResolvedGate): VisitorSettings => {
  const settings = visitorSettingsOf(gate, false)
  return { mode: 'page', ...Object.fromEntries(INVITE_KEYS.flatMap((key) => (settings[key] === undefined ? [] : [[key, settings[key]]]))) }
}

/** A hint on each of the first pages whose tag lacks an attribute `invite` holds, with those to add and the pictures the folder lacks, then one line for the others. */
function inviteHints (site: Site, pages: readonly Read[], invite: VisitorSettings): Finding[] {
  const held = new Set(site.files())
  const lacking = pages.flatMap(({ path, tag }) => {
    const keys = tag === undefined ? [] : INVITE_KEYS.filter((key) => invite[key] !== undefined && !tag.has(`data-${key}`))
    return keys.length === 0 ? [] : [{ path, keys }]
  })
  const shown = lacking.slice(0, MOST_PAGES_WITHOUT_LINK).map(({ path, keys }) => {
    const attributes = keys.map((key) => ` data-${key}="${escapeAttribute(invite[key] as string)}"`).join('')
    const pictures = keys.flatMap((key) => (key === 'icon' || key === 'background' ? [invite[key] as string] : [])).filter((name) => !held.has(`${VISITOR_FOLDER}/${name}`))
    return hint(path, words.pageVisitorInvite(attributes, pictures))
  })
  return lacking.length > MOST_PAGES_WITHOUT_LINK ? [...shown, hint('.', words.pagesVisitorInviteMore(lacking.length - MOST_PAGES_WITHOUT_LINK))] : shown
}

/** A picture name a tag gives: a file beside the script, as the visitor page takes one. */
const PICTURE_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}\.(?:png|jpe?g|webp|avif|gif|svg)$/i

/** A warning on the first page that carries the visitor page for each of its files that no tag loads and the site folder lacks, the pictures its tag names among them. */
function missingFiles (site: Site, pages: readonly Read[]): Finding[] {
  const carrier = pages.find((page) => page.carries)
  if (carrier === undefined) return []
  const held = new Set(site.files())
  const named = (['data-icon', 'data-background'] as const).map((name) => carrier.tag?.get(name) ?? '').filter((name) => PICTURE_NAME.test(name))
  return [...NOT_LOADED_BY_A_TAG, ...named].filter((name) => !held.has(`${VISITOR_FOLDER}/${name}`)).map((name) => warning(carrier.path, words.reachVisitorFileMissing(`${VISITOR_FOLDER}/${name}`)))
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
  const invite = inviteOf(gate)
  return [
    ...(built && gate.mode !== 'off' && gate.address === undefined ? [hint(words.PROJECT_FILE, words.reachVisitorNoAddress)] : []),
    ...(asked ? noVisitorHints(pages, invite) : []),
    ...(asked ? inviteHints(ctx.site, pages, invite) : []),
    ...missingFiles(ctx.site, pages)
  ]
}
