// The pages of a site folder against the policy Orivon serves a registered site's pages with: scripts from the site's own files
// only. A page that holds an inline script, an `on...=` attribute, an inline import map or a script of another host works until the
// person accepts the site and is dead after, with nothing shown and the refusal in the console only, so `check` says what is on each
// page that will not run before the page is opened in Orivon. What counts as a script that runs is what `fitPage` reads, through the
// same helpers, so `check` and `build` cannot disagree; what `fitPage` says of a page it cannot fit is passed on in its own words.
import { fitPage } from '../bundle/page.ts'
import { compiles, eventOf, isWindowEvent, lateHandlers, repeatedHandlers } from '../bundle/page-handlers.ts'
import { folderOf, isManifestLink, manifestHref } from '../bundle/page-head.ts'
import { readPage } from '../bundle/page-read.ts'
import { repeatedOnScript, scriptKind } from '../bundle/page-script.ts'
import { PAGE, UTF8 } from '../bundle/tree.ts'
import { isVisitorFile } from '../bundle/visitor.ts'
import { isBundled } from '../bundle/walk.ts'
import { nameOf } from '../compat.ts'
import type { CompatEntry } from '../compat.ts'
import { hint, problem, warning } from '../findings.ts'
import type { Finding } from '../findings.ts'
import { declaredIntegrations } from '../manifest-read.ts'
import type { Site } from '../site.ts'
import * as words from '../words.ts'
import type { Context } from './context.ts'
import { SERVER_FOLDER } from '../server/settings.ts'

/** The most findings of one kind that one page shows; the rest are counted in one line. */
export const MOST_OF_A_KIND = 3
/** The most pages shown without the link to the manifest; the rest are counted in one line. */
export const MOST_PAGES_WITHOUT_LINK = 3
/** The schemes a script source may be that name no host, so they let no script of another host load. */
const HOSTLESS_SCHEMES = ['data:', 'blob:', 'filesystem:', 'mediastream:']
/** How many characters of an inline script a finding quotes. */
const STARTS_WITH = 40
/** A made-up address for the site, so the URL parser says whether a script's address names a host of its own. */
const SITE = 'https://site.invalid/'

interface Found {
  /** What the finding is an instance of, so that a page full of one thing is not listed in full. */
  kind: string
  finding: Finding
  /** Where in the page it is, so that the findings are listed in the order the page holds them. */
  at: number
}

/** The host an address of a script names, or undefined when it is a file of the site (or no address a browser fetches from a host). */
function hostOf (address: string): string | undefined {
  try {
    const url = new URL(address, SITE)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname !== new URL(SITE).hostname ? url.host : undefined
  } catch {
    return undefined
  }
}

/** How a script's text begins, on one line: its first characters with each run of blanks one space. */
function startOf (text: string): string {
  const plain = text.replace(/\s+/g, ' ').trim()
  return plain.length > STARTS_WITH ? `${plain.slice(0, STARTS_WITH)}...` : plain
}

/** Whether a policy's script sources let a script load from a host other than the site's own: a source that is no keyword and no scheme that names no host. */
function admitsOtherHosts (sources: readonly string[]): boolean {
  return sources.some((source) => !source.startsWith("'") && !HOSTLESS_SCHEMES.includes(source))
}

/**
 * Whether a script of another host is a problem for this target: it records the script sources a registered site's pages are served
 * with, and they admit the site's own files only. The pages rule and the reach rule both ask, so a script address is said once.
 */
export function refusesOtherHostScripts (target: CompatEntry): boolean {
  return target.pagePolicy !== undefined && !admitsOtherHosts(target.pagePolicy.scriptSources)
}

/** The pages of the site folder: the HTML files the bundle holds, but the text of the visitor page, which is the SDK's and holds no script and no manifest link on purpose. */
export const pagesOf = (site: Site): string[] => site.files().filter((path) => PAGE.test(path) && isBundled(path) && !isVisitorFile(path) && !path.startsWith(`${SERVER_FOLDER}/`))

/** The first `MOST_OF_A_KIND` of each kind, in the order found, then one line for the rest of each kind, at the level of its kind. */
function limited (found: readonly Found[], path: string): Finding[] {
  const shown = new Map<string, number>()
  const rest = new Map<string, { level: Finding['level'], count: number }>()
  const kept: Finding[] = []
  for (const { kind, finding } of found) {
    const count = shown.get(kind) ?? 0
    if (count < MOST_OF_A_KIND) {
      shown.set(kind, count + 1)
      kept.push(finding)
    } else rest.set(kind, { level: finding.level, count: (rest.get(kind)?.count ?? 0) + 1 })
  }
  for (const { level, count } of rest.values()) kept.push({ level, file: path, what: words.pageMore(count) })
  return kept
}

interface Read {
  found: Found[]
  /** Whether the page names the manifest in a link, which is what makes Orivon look for it. */
  linked: boolean
}

/** What on the page at `path` will not run in Orivon, in the order the page holds it, and whether it carries the link to the manifest. */
function readFindings (text: string, path: string, built: boolean, otherHostsRefused: boolean): Read {
  const source = text.startsWith('﻿') ? text.slice(1) : text
  const page = readPage(source)
  const fit = fitPage(source, path, { keepDataFrames: true })
  // What `fitPage` says of a page it fits (a handler or a script left because the text repeats an attribute) is said once, by it; a page it leaves as written says none of it.
  const fitted = fit.asWritten !== true
  // A build moves what it can, so a folder it wrote that still holds a script was changed after it; for a page it cannot fit, it moves nothing.
  const buildMoves = built && fit.files.length > 0
  const found: Found[] = []
  /** Whether a build moves this attribute of a page it fits: a value that is not code is left where it is written, so a folder that holds one was not changed after the build. */
  const movedBy = (tag: string, name: string, value: string): boolean => {
    const event = eventOf(name)
    return buildMoves && event !== undefined && compiles({ event, window: isWindowEvent(tag, event), code: value })
  }
  const add = (kind: string, finding: Finding, at = Infinity): void => { found.push({ kind, finding, at }) }
  const importMaps = new Set<string>()
  let linked = false
  for (const element of page.elements) {
    const open = element.open
    if (open === undefined) continue
    const line = page.lineAt(open.start)
    if (isManifestLink(element)) linked = true
    if (element.html && element.name === 'script') {
      const kind = scriptKind(element.attrs)
      const address = element.attrs.get('src')
      if (address !== undefined) {
        if ((kind === 'classic' || kind === 'module') && otherHostsRefused && hostOf(address) !== undefined) add('remote', problem(path, words.pageRemoteScript(line, address)), open.start)
      } else if (kind === 'importmap') {
        importMaps.add(words.pageImportMap(line))
        add('import map', problem(path, words.pageImportMap(line)), open.start)
      } else if ((kind === 'classic' || kind === 'module') && element.close !== undefined) {
        const body = source.slice(open.end, element.close.start)
        const said = fitted && repeatedOnScript(element, kind).length > 0
        if (body.trim() !== '' && !said) add('inline script', problem(path, words.pageInlineScript(line, startOf(body), buildMoves)), open.start)
      }
    }
    // An attribute the page's text gives no place, and one it writes more than once for the element, is said by `fitPage`, once, below, for a page it fits; no build moves it, so it is
    // no handler to move. On a page it leaves as written it says neither, and each is a handler the policy refuses.
    const left = fitted ? [...lateHandlers(element), ...repeatedHandlers(element)] : []
    for (const [name, value] of element.attrs) {
      if (eventOf(name) !== undefined && value.trim() !== '' && !left.includes(name)) add('handler', problem(path, words.pageHandlerAttribute(line, element.name, name, movedBy(element.name, name, value))), open.start)
    }
  }
  // What a template holds is no script of the page, but a handler there is moved as any, since a copy carries it.
  for (const element of page.templated) {
    const open = element.open
    if (open === undefined || element.declared) continue
    const left = fitted ? repeatedHandlers(element) : []
    for (const [name, value] of element.attrs) {
      if (eventOf(name) !== undefined && value.trim() !== '' && !left.includes(name)) add('handler', problem(path, words.pageHandlerAttribute(page.lineAt(open.start), element.name, name, movedBy(element.name, name, value))), open.start)
    }
  }
  found.sort((one, other) => one.at - other.at)
  // fitPage's hints describe the move it makes, which check does not; its import map warning is said above as a problem.
  for (const finding of fit.findings) {
    if (finding.level === 'warning' && !importMaps.has(finding.what)) add(finding.what.replace(/^line \d+: /, ''), finding)
  }
  return { found, linked }
}

/**
 * Every page of the site folder against the policy the targeted Orivon serves a registered site's pages with. An Orivon that
 * records none gets one hint and no page is read, since every sentence below says what that policy refuses.
 */
export function pageRules (ctx: Context): Finding[] {
  const pages = pagesOf(ctx.site)
  if (pages.length === 0) return []
  const policy = ctx.target.pagePolicy
  if (policy === undefined) return [hint('.', words.pagePolicyNotRecorded(nameOf(ctx.target)))]
  const built = ctx.built ?? ctx.config.build !== undefined
  // Orivon finds a site's manifest by the link in a page; an integration's folder is added from the browser's own screens.
  const askedForLink = !built && declaredIntegrations(ctx.manifest).length === 0
  const otherHostsRefused = refusesOtherHostScripts(ctx.target)
  const found: Finding[] = []
  const unlinked: string[] = []
  for (const path of pages) {
    const bytes = ctx.site.read(path)
    if (bytes === undefined) continue
    let text: string
    try {
      text = UTF8.decode(bytes)
    } catch {
      found.push(warning(path, words.pageNotUtf8))
      continue
    }
    const read = readFindings(text, path, built, otherHostsRefused)
    found.push(...limited(read.found, path))
    // A built tree always has the link; for a project with no build, the page is where it is written.
    if (!read.linked && askedForLink) unlinked.push(path)
  }
  for (const path of unlinked.slice(0, MOST_PAGES_WITHOUT_LINK)) found.push(hint(path, words.pageNoManifestLink(`<link rel="orivon-manifest" href="${manifestHref(folderOf(path))}">`)))
  if (unlinked.length > MOST_PAGES_WITHOUT_LINK) found.push(hint('.', words.pagesNoManifestLinkMore(unlinked.length - MOST_PAGES_WITHOUT_LINK)))
  return found
}
