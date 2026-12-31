// What `check` says of a project that places the visitor page: one hint when there is no address to hand Orivon, and nothing at all about the files
// of the visitor page or the tags and the text a page now holds.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { VISITOR_FILES, VISITOR_FOLDER, visitorBytes } from '../src/bundle/visitor.ts'
import { checkManifest } from '../src/commands/check.ts'
import { loadCompat } from '../src/compat.ts'
import { hint } from '../src/findings.ts'
import { pageRules } from '../src/rules/pages.ts'
import { missingFileFindings } from '../src/rules/reach-missing.ts'
import { diskSite } from '../src/site.ts'
import { parseProjectText } from '../src/project.ts'
import type { ProjectSettings } from '../src/project.ts'
import * as words from '../src/words.ts'
import { run } from './bundle-support.ts'
import { ENV, built, pagesBuilt } from './build-support.ts'
import { CONFIG, REAL, goodManifest, memorySite } from './support.ts'

vi.setConfig({ testTimeout: 300_000 })

const HINT = `hint orivon.json: ${words.reachVisitorNoAddress}`
const BUILD = { command: 'vite build', output: 'dist' }
const configOf = (project: Record<string, unknown>): ProjectSettings => parseProjectText(JSON.stringify(project)).settings as ProjectSettings
const findingsFor = async (config: ProjectSettings): Promise<string[]> => (await checkManifest({ manifest: goodManifest(), site: memorySite({}), config, entries: loadCompat(), target: REAL, scoreHints: false })).findings.map((found) => found.what)

describe('the hint that a visitor on an ordinary domain has no address to be sent to', () => {
  it('is said once for a project with a build and the visitor page, whatever its mode, when it names no address', async () => {
    for (const project of [{ build: BUILD }, { build: BUILD, gate: 'page' }, { build: BUILD, gate: 'card' }, { build: BUILD, gate: { mount: '/repo' } }]) {
      expect((await findingsFor(configOf(project))).filter((what) => what === words.reachVisitorNoAddress), JSON.stringify(project)).toEqual([words.reachVisitorNoAddress])
    }
  })

  it('is a hint, in the project file, and never a warning or a problem', async () => {
    const found = (await checkManifest({ manifest: goodManifest(), site: memorySite({}), config: configOf({ build: BUILD }), entries: loadCompat(), target: REAL, scoreHints: false })).findings
    expect(found.filter((one) => one.what === words.reachVisitorNoAddress)).toEqual([hint('orivon.json', words.reachVisitorNoAddress)])
  })

  it('is not said when an address is named, when the gate is off, or when the project has no build', async () => {
    for (const project of [{ build: BUILD, gate: { address: 'mysite.eth' } }, { build: BUILD, gate: { mode: 'card', address: 'ipfs://bafy' } }, { build: BUILD, gate: 'off' }, { build: BUILD, gate: { mode: 'off' } }, {}, { gate: 'page' }]) {
      expect(await findingsFor(configOf(project)), JSON.stringify(project)).not.toContain(words.reachVisitorNoAddress)
    }
  })

  it('shows in the lines check prints for a built project, and not for one with an address', async () => {
    const { root } = await pagesBuilt()
    expect((await run(root, ENV, 'check')).out).toContain(HINT)
    const named = await pagesBuilt({ address: 'mysite.eth' })
    expect((await run(named.root, ENV, 'check')).out.filter((line) => line.includes('visitor'))).toEqual([])
  })

  it('does not stop pack or hash: it is a hint', async () => {
    const { root } = await pagesBuilt()
    expect((await run(root, ENV, 'pack')).code).toBe(0)
  })
})

describe('what check says of a tree that holds the visitor page', () => {
  it('names no file of orivon-gate/: the download address its script names is one it navigates to and never fetches from', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    const ran = await run(root, ENV, 'check')
    expect(ran.code).toBe(0)
    expect(ran.out.filter((line) => line.includes('orivon-gate'))).toEqual([])
    expect(ran.out.filter((line) => /latest\.orivonstack\.com/.test(line))).toEqual([])
  })

  it('says the same of the pages with the tags and the text as of the pages without them: only what a page of the project says', async () => {
    const off = await pagesBuilt('off')
    const placed = await pagesBuilt({ address: 'mysite.eth' })
    // A finding names its line in the page `check` read, which the visitor page's tags push down.
    const unplaced = (ran: Awaited<ReturnType<typeof run>>): typeof ran => ({ ...ran, out: ran.out.map((line) => line.replace(/\bon line \d+/, 'on line N')) })
    const without = await run(off.root, ENV, 'check')
    expect(without.out.filter((line) => /^(?:problem|warning|hint) /.test(line)).length).toBeGreaterThan(0)
    expect(unplaced(await run(placed.root, ENV, 'check'))).toEqual(unplaced(without))
  })

  it('still reads a script of the project\'s own that names a server, beside the visitor page\'s files', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    writeFileSync(join(root, 'build/app.js'), 'fetch("https://api.example.com/x")\n')
    await run(root, ENV, 'build', '--no-run')
    const ran = await run(root, ENV, 'check')
    expect(ran.out.join('\n')).toContain('api.example.com')
    expect(ran.out.filter((line) => line.includes('orivon-gate'))).toEqual([])
  })

  it('has two tags on every page that lead to files of the site folder, which the rule for a file a page loads and the site lacks would say if they did not', async () => {
    const { root } = await pagesBuilt({ address: 'mysite.eth' })
    const site = diskSite(join(root, 'dist'))
    const files = site.files()
    expect(files).toContain('orivon-gate/core.js')
    expect(missingFileFindings(site, files)).toEqual([])
    const lacking = missingFileFindings(site, files.filter((file) => file !== 'orivon-gate/core.js'))
    expect(lacking.length).toBeGreaterThan(0)
    expect(lacking.every((found) => found.what.includes('orivon-gate/core.js'))).toBe(true)
    expect(lacking.map((found) => found.file).sort()).toEqual(['docs/guide/index.html', 'docs/page.html', 'index.html'])
  })

  it('is left out of the page rules: the visitor page\'s text is no page of the site, so it is not asked for a link to the manifest', () => {
    const own = { 'index.html': '<!doctype html>\n<html>\n<head>\n<title>t</title>\n<link rel="orivon-manifest" href=".well-known/orivon.json">\n</head>\n<body></body>\n</html>\n' }
    const visitor = Object.fromEntries(VISITOR_FILES.map((name) => [`${VISITOR_FOLDER}/${name}`, visitorBytes(name)]))
    const over = (files: Record<string, string | Buffer>): Parameters<typeof pageRules>[0] => ({ manifest: {}, site: memorySite(files), config: CONFIG, target: { ...REAL, pagePolicy: { scriptSources: ["'self'"] } }, entries: [REAL], definedHere: new Set() })
    expect(pageRules(over({ ...own, ...visitor }))).toEqual(pageRules(over(own)))
    expect(pageRules(over({ ...own, ...visitor }))).toEqual([])
  })

  it('is as quiet as it was for a project with the gate off, but for the hint about the address', async () => {
    const off = await built()
    expect((await run(off.root, ENV, 'check')).out.some((line) => line.includes('orivon-gate'))).toBe(false)
  })
})
