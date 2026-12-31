// What `check` says of the visitor page in a project with no `build`, where the pages are the developer's own: one hint on each page that
// has none of it, up to the limit the other page rules use; a warning for each file of the visitor page that a page which carries it lacks;
// and nothing at all for a page that carries it with its files, or for a project that sets `gate` to `off`.
import { describe, expect, it, vi } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes, visitorNoscript, visitorOptions, visitorTags } from '../src/bundle/visitor.ts'
import { checkManifest } from '../src/commands/check.ts'
import { loadCompat } from '../src/compat.ts'
import { fitPage } from '../src/bundle/page.ts'
import { hint, warning } from '../src/findings.ts'
import type { Finding } from '../src/findings.ts'
import { MOST_PAGES_WITHOUT_LINK } from '../src/rules/pages.ts'
import { parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, pagesBuilt } from './build-support.ts'
import { REAL, goodManifest, memorySite } from './support.ts'

vi.setConfig({ testTimeout: 300_000 })

const MANIFEST = { orivonApiVersion: 0, id: 'plain-site', name: 'Plain', version: '0.1.0', entry: 'index.html', capabilities: {} }
const BARE = '<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n<body>\n</body>\n</html>\n'
const DOCS = BARE.replace('href=".well-known', 'href="../.well-known')
/** The page as `build` would write it for the visitor page, at the path given. */
const carrying = (text: string, path: string): string => fitPage(text, path, visitorOptions({ mode: 'page' })).text
const FILES = Object.fromEntries(VISITOR_FILES.map((name) => [`${VISITOR_FOLDER}/${name}`, visitorBytes(name)]))
const without = (...names: string[]): Record<string, Buffer> => Object.fromEntries(Object.entries(FILES).filter(([path]) => !names.some((name) => path.endsWith(`/${name}`))))
const NO_TAGS = (path: string, folder = ''): Finding => hint(path, words.pageNoVisitor(visitorTags(folder, { mode: 'page' })))

const configOf = (project: Record<string, unknown> = {}): ProjectSettings => parseProjectText(JSON.stringify({ ...(project['build'] === undefined ? { site: 'site' } : {}), ...project })).settings as ProjectSettings
/** What `check` finds in a site folder of `files` with no hash declared, which the rule for files not in `assets` would say of every file and these specs are not about. */
async function findingsFor (files: Record<string, string | Buffer>, project: Record<string, unknown> = {}, manifest: object = MANIFEST): Promise<Finding[]> {
  const site = memorySite({ '.well-known/orivon.json': JSON.stringify(manifest), ...files })
  const found = (await checkManifest({ manifest: manifest as Record<string, unknown>, site, config: configOf(project), entries: loadCompat(), target: REAL, scoreHints: false })).findings
  return found.filter((one) => !/is in the site folder but not in assets/.test(one.what))
}
const visitorFindings = (found: readonly Finding[]): Finding[] => found.filter((one) => /visitor page/.test(one.what))

describe('check of a project with no build, on a page with no visitor page', () => {
  it('hints once on the page, names it, and says where the two tags go as the page needs them', async () => {
    const found = await findingsFor({ 'index.html': BARE, 'docs/a.html': DOCS })
    expect(found.filter((one) => one.level === 'hint')).toEqual([NO_TAGS('docs/a.html', 'docs/'), NO_TAGS('index.html')])
    expect(words.pageNoVisitor(visitorTags('docs/', { mode: 'page' }))).toContain('<script src="../orivon-gate/core.js"></script><script src="../orivon-gate/gate.js"></script>')
  })

  it('shows at most as many pages as the pages with no manifest link, then one line for the rest', async () => {
    const pages = Object.fromEntries(Array.from({ length: MOST_PAGES_WITHOUT_LINK + 2 }, (_, index) => [`p${String(index)}.html`, BARE]))
    const found = (await findingsFor(pages)).filter((one) => /visitor page/.test(one.what))
    expect(found).toEqual([
      ...Array.from({ length: MOST_PAGES_WITHOUT_LINK }, (_, index) => NO_TAGS(`p${String(index)}.html`)),
      hint('.', words.pagesNoVisitorMore(2))
    ])
  })

  it('is said for a page of any mode of the project but off, and never for the seven files themselves', async () => {
    for (const project of [{}, { gate: 'page' }, { gate: 'card' }, { gate: { mode: 'card', address: 'mysite.eth' } }]) {
      expect(visitorFindings(await findingsFor({ 'index.html': BARE, ...FILES }, project)), JSON.stringify(project)).toEqual([NO_TAGS('index.html')])
    }
  })

  it('is not said when the project sets gate to off, whether as a word or as a mode', async () => {
    for (const project of [{ gate: 'off' }, { gate: { mode: 'off' } }]) expect(visitorFindings(await findingsFor({ 'index.html': BARE }, project)), JSON.stringify(project)).toEqual([])
  })

  it('is not said for the folder of an integration, which the browser adds from its own screens, nor for a project with a build', async () => {
    expect(visitorFindings(await findingsFor({ 'index.html': BARE }, {}, goodManifest()))).toEqual([])
    const built = (await findingsFor({ 'index.html': BARE }, { build: { command: 'vite build', output: 'dist' }, gate: { address: 'mysite.eth' } })).filter((one) => one.what !== words.reachVisitorNoAddress)
    expect(visitorFindings(built)).toEqual([])
  })
})

describe('check of a project with no build, on a page that carries the visitor page', () => {
  const page = carrying(BARE, 'index.html')

  it('says nothing of it when its seven files are there, in any mode, with or without a gate key', async () => {
    expect(page).toContain(visitorTags('', { mode: 'page' }))
    expect(page).toContain(visitorNoscript().trim())
    for (const project of [{}, { gate: 'off' }, { gate: 'card' }]) expect(await findingsFor({ 'index.html': page, ...FILES }, project), JSON.stringify(project)).toEqual([])
  })

  it('warns, naming each file of the seven a tag does not load, when it is not in the site folder', async () => {
    for (const name of ['gate.css', 'orivon-mark.png', 'noscript.html', 'default-icon.svg', 'default-background.svg']) {
      expect(await findingsFor({ 'index.html': page, ...without(name) }), name).toEqual([warning('index.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/${name}`))])
    }
  })

  it('names a script it loads that is not there, in the words of the rule for a file a page loads and the site lacks', async () => {
    for (const name of ['core.js', 'gate.js']) {
      const found = await findingsFor({ 'index.html': page, ...without(name) })
      expect(found.map((one) => [one.level, one.file]), name).toEqual([['warning', 'index.html']])
      expect(found[0]?.what, name).toContain(`${VISITOR_FOLDER}/${name}`)
    }
  })

  it('warns of every file of the folder when it is gone, once, on the first page by path that carries the tags', async () => {
    const found = await findingsFor({ 'index.html': page, 'docs/b.html': carrying(DOCS, 'docs/b.html') })
    for (const name of ['gate.css', 'orivon-mark.png', 'noscript.html', 'default-icon.svg', 'default-background.svg']) expect(found).toContainEqual(warning('docs/b.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/${name}`)))
    expect(found.filter((one) => one.what.startsWith('loads the visitor page'))).toHaveLength(5)
  })

  it('warns with a project set to off too, since the page asks for the files', async () => {
    expect(await findingsFor({ 'index.html': page, ...without('gate.css') }, { gate: 'off' })).toEqual([warning('index.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/gate.css`))])
  })

  it('finds a page in a folder by the files it names relative to its own folder', async () => {
    const inside = carrying(DOCS, 'docs/a.html')
    expect(inside).toContain('../orivon-gate/gate.js')
    expect(await findingsFor({ 'index.html': page, 'docs/a.html': inside, ...FILES })).toEqual([])
    expect(await findingsFor({ 'index.html': page, 'docs/a.html': inside, ...without('gate.css') })).toEqual([warning('docs/a.html', words.reachVisitorFileMissing(`${VISITOR_FOLDER}/gate.css`))])
  })
})

describe('one rule for a built site and a hand-made one', () => {
  it('finds nothing to say of a tree `build` wrote, as it finds nothing of the page made by hand', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    const ran = await run(root, ENV, 'check')
    expect(ran.code).toBe(0)
    expect(ran.out.filter((line) => /visitor page|orivon-gate/.test(line))).toEqual([])
  })
})
